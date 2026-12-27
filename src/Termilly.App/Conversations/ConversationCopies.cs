using System.IO;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Termilly.Desktop.Features;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Conversations;

/// <summary>A conversation to copy: up to the prompt <paramref name="Before"/> (its line's key in the chat), or all of it.</summary>
internal sealed record CopyRequest(string Session, string? Folder, string? Before);

/// <summary>One agent's way of copying a conversation, where its own command can't.</summary>
internal interface IConversationCopier
{
    /// <summary>The agent (AgentKinds).</summary>
    string Agent { get; }

    /// <summary>
    /// The copy's session, to be resumed like any other; null when nothing came before that prompt. Throws an
    /// <see cref="IOException"/> that says why it couldn't.
    /// </summary>
    string? Copy(CopyRequest request);
}

/// <summary>
/// Claude Code's: its command copies a whole conversation only, so one that ends earlier is a shortened copy of the
/// transcript, under an id of its own beside the first (tried with Claude Code 2.1.358).
/// </summary>
internal sealed class ClaudeCopier(string projects) : IConversationCopier
{
    private static class Fields
    {
        public const string Uuid = "uuid";
        public const string Parent = "parentUuid";
        public const string Session = "sessionId";
        public const string Sidechain = "isSidechain";
    }

    public string Agent => AgentKinds.Claude;

    public string? Copy(CopyRequest request)
    {
        var path = UsageTracker.FindTranscript(projects, request.Session)
            ?? throw new IOException("The conversation’s file isn’t there.");
        var lines = TranscriptLines.Read(path).ToArray();
        var end = End(lines, request.Before);
        var copy = Guid.NewGuid().ToString();
        var kept = lines.Take(end).Select(line => Kept(line, copy)).OfType<string>().ToArray();
        if (kept.Length == 0)
        {
            return null;
        }
        File.WriteAllLines(Path.Combine(Path.GetDirectoryName(path)!, copy + Path.GetExtension(path)), kept, new UTF8Encoding(false));
        return copy;
    }

    /// <summary>
    /// How many lines come before the prompt: up to the one it followed, not simply those above it, as the user may have
    /// gone back in the conversation before asking it.
    /// </summary>
    private static int End(string[] lines, string? before)
    {
        if (before is null)
        {
            return lines.Length;
        }
        var prompt = lines.Where(l => l.Contains(before, StringComparison.Ordinal)).Select(TranscriptLines.Parse)
            .FirstOrDefault(l => l?[Fields.Uuid].AsText() == before) ?? throw new IOException("That prompt isn’t in the conversation any more.");
        return prompt[Fields.Parent].AsText() is { } parent
            ? Array.FindIndex(lines, l => l.Contains(parent, StringComparison.Ordinal) && TranscriptLines.Parse(l)?[Fields.Uuid].AsText() == parent) + 1
            : 0;
    }

    /// <summary>
    /// A line as the copy has it. Only what was said, with what came of it, has a uuid: the rest (names, snapshots of
    /// files, the queue) is about the first conversation. A subagent's own lines are left out.
    /// </summary>
    private static string? Kept(string line, string session)
    {
        if (TranscriptLines.Parse(line) is not { } root || root[Fields.Uuid].AsText() is null || root[Fields.Sidechain].AsBool() == true)
        {
            return null;
        }
        root[Fields.Session] = session;
        return root.ToJsonString();
    }
}

/// <summary>Codex's: its app server copies a conversation up to a turn, with no turn spent (tried with Codex 0.180.0).</summary>
internal sealed class CodexCopier(string sessions, IProcessRunner runner, IInstalledAgents installed) : IConversationCopier
{
    private const int ForkId = 2;
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);
    private static readonly byte[] Answer = Encoding.UTF8.GetBytes($"\"id\":{ForkId},");

    private static class Fields
    {
        public const string Type = "type";
        public const string Payload = "payload";
        public const string TurnId = "turn_id";
        public const string Cwd = "cwd";
        public const string Item = "item";
        public const string Id = "id";
        public const string Result = "result";
        public const string Thread = "thread";
        public const string Error = "error";
        public const string Message = "message";
    }

    private const string TurnStarted = "task_started";

    public string Agent => AgentKinds.Codex;

    public string? Copy(CopyRequest request)
    {
        var path = CodexFiles.FindRollout(sessions, request.Session) ?? throw new IOException("The conversation’s file isn’t there.");
        var last = request.Before is { } before ? TurnBefore(path, before) : null;
        if (request.Before is not null && last is null)
        {
            return null;
        }
        var codex = installed.Find(Agent) ?? throw new IOException("Codex isn’t installed.");
        var result = runner.Run(new ProcessRequest(codex, [PlanLimitReaders.CodexAppServer])
        {
            WorkingDirectory = request.Folder, Timeout = Timeout, Input = Ask(request, last),
            DoneWhen = output => output.Length > 0 && output[^1] == '\n' && output.AsSpan().IndexOf(Answer) >= 0,
        });
        return ThreadIn(result.Text);
    }

    /// <summary>The turn before the one a prompt's item is in; null when that is the first.</summary>
    private static string? TurnBefore(string path, string item)
    {
        string? before = null;
        string? turn = null;
        foreach (var root in TranscriptLines.Objects(path, [$"\"type\":\"{TurnStarted}\"", $"\"id\":\"{item}\""]))
        {
            if (root[Fields.Payload] is not JsonObject payload)
            {
                continue;
            }
            if (payload[Fields.Type].AsText() == TurnStarted)
            {
                (before, turn) = (turn, payload[Fields.TurnId].AsText());
            }
            else if ((payload[Fields.Item] as JsonObject)?[Fields.Id].AsText() == item)
            {
                return before;
            }
        }
        throw new IOException("That prompt isn’t in the conversation any more.");
    }

    /// <summary>The app server's JSON-RPC, a message a line: introduce, then the copy.</summary>
    private static string Ask(CopyRequest request, string? lastTurn)
    {
        var fork = new JsonObject { ["threadId"] = request.Session };
        if (lastTurn is not null)
        {
            fork["lastTurnId"] = lastTurn;
        }
        if (request.Folder is { } folder)
        {
            fork[Fields.Cwd] = folder;
        }
        return PlanLimitReaders.CodexHello + new JsonObject { [Fields.Id] = ForkId, ["method"] = "thread/fork", ["params"] = fork }.ToJsonString() + "\n";
    }

    private static string ThreadIn(string output)
    {
        var answer = output.Split('\n').Select(TranscriptLines.Parse).FirstOrDefault(l => l?[Fields.Id].AsLong() == ForkId);
        return answer?[Fields.Result]?[Fields.Thread]?[Fields.Id].AsText()
            ?? throw new IOException(answer?[Fields.Error]?[Fields.Message].AsText() ?? "Codex didn’t copy the conversation.");
    }
}

/// <summary>OpenCode's: its API copies a conversation; its command that opens one can't (tried with OpenCode 2.6.4).</summary>
internal sealed class OpenCodeCopier(IProcessRunner runner, IInstalledAgents installed) : IConversationCopier
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);
    /// <summary>What a request is sent with.</summary>
    private const string Data = "-d";

    private static class Fields
    {
        public const string Data = "data";
        public const string Directory = "directory";
        public const string Id = "id";
        public const string Message = "message";
    }

    public string Agent => AgentKinds.OpenCode;

    public string? Copy(CopyRequest request)
    {
        // Its conversations have no Chat view, where an earlier prompt is picked.
        if (request.Before is not null)
        {
            throw new NotSupportedException("OpenCode’s conversations are copied whole.");
        }
        if (!FolderNames.IsSessionId(request.Session))
        {
            throw new IOException("That isn’t an OpenCode session.");
        }
        var opencode = installed.Find(Agent) ?? throw new IOException("OpenCode isn’t installed.");
        var copied = Post(opencode, request.Folder, $"/api/session/{request.Session}/fork", []);
        var session = AnswerIn(copied.Text)?[Fields.Data]?[Fields.Id].AsText() ?? throw Refused(copied);
        if (request.Folder is { } folder && Post(opencode, folder, $"/api/session/{session}/move", new JsonObject { [Fields.Directory] = folder }) is { Succeeded: false } unmoved)
        {
            // Left where it is, it would work in the first chat's folder, not in the new worktree.
            throw Refused(unmoved);
        }
        return session;
    }

    /// <summary>One request, to a server of its own: it answers whether OpenCode runs in the background or not.</summary>
    private ProcessResult Post(string opencode, string? folder, string path, JsonObject body) =>
        runner.Run(new ProcessRequest(opencode, ["api", "--standalone", "post", path, Data, body.ToJsonString()]) { WorkingDirectory = folder, Timeout = Timeout });

    private static IOException Refused(ProcessResult result) =>
        new(AnswerIn(result.Text)?[Fields.Message].AsText() ?? result.FirstErrorLine ?? "OpenCode didn’t copy the conversation.");

    private static JsonObject? AnswerIn(string output) => output.Split('\n').Select(TranscriptLines.Parse).FirstOrDefault(l => l is not null);
}
