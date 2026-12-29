using System.IO;
using System.Text.Json.Nodes;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Conversations;

/// <summary>
/// Codex's conversations: a rollout file per session, in a folder per day (sessions/2026/11/09/rollout-…-&lt;session&gt;.jsonl).
/// Their names are in session_index.jsonl beside them, the last one written for a session counting.
/// </summary>
internal sealed class CodexConversations(string home) : IConversationSource
{
    private const string Pattern = "rollout-*.jsonl";
    private const string IndexFile = "session_index.jsonl";
    /// <summary>A session id: the end of the rollout's name (a UUID, its five groups).</summary>
    private const int IdGroups = 5;

    private static class Fields
    {
        public const string Type = "type";
        public const string Payload = "payload";
        public const string Timestamp = "timestamp";
        public const string Cwd = "cwd";
        public const string Source = "source";
        public const string Git = "git";
        public const string Branch = "branch";
        public const string Model = "model";
        public const string Role = "role";
        public const string Content = "content";
        public const string Id = "id";
        public const string ThreadName = "thread_name";
        public const string Item = "item";
        public const string ExitCode = "exit_code";
        public const string ParsedCmd = "parsed_cmd";
        public const string Cmd = "cmd";
    }

    private static class Types
    {
        public const string Meta = "session_meta";
        public const string TurnContext = "turn_context";
        public const string Item = "response_item";
        public const string Message = "message";
        public const string Input = "input_text";
        public const string Output = "output_text";
        public const string Command = "CommandExecution";
        public const string Aborted = "turn_aborted";
    }

    private static class Roles
    {
        public const string User = "user";
        public const string Assistant = "assistant";
    }

    /// <summary>Where a session started from: these are a person at a terminal or an editor; exec and the rest aren't.</summary>
    private static readonly HashSet<string> ByHand = ["cli", "vscode"];

    /// <summary>The instructions Codex adds to the first prompt: a heading, not a tag.</summary>
    private const string AgentsFile = "# AGENTS.md instructions";

    private static readonly string[] Wanted = ["\"type\":\"session_meta\"", "\"type\":\"turn_context\"", "\"type\":\"message\""];

    private Dictionary<string, string> _names = new(StringComparer.Ordinal);

    public string Agent => AgentKinds.Codex;

    private string Sessions => Path.Combine(home, CodexFiles.Sessions);

    public bool NamesApart => true;

    public ConversationListing? List(IReadOnlyCollection<string> folders)
    {
        ReadNames();
        return TranscriptLines.Sessions(TranscriptLines.Files(Sessions, Pattern, SearchOption.AllDirectories), f => SessionOf(f.Name));
    }

    public string? Title(ConversationFile file) => _names.GetValueOrDefault(file.Session);

    /// <summary>The session in a rollout's name: rollout-2026-12-11T02-00-49-&lt;uuid&gt;.jsonl.</summary>
    internal static string SessionOf(string fileName)
    {
        var parts = Path.GetFileNameWithoutExtension(fileName).Split('-');
        return parts.Length > IdGroups ? string.Join('-', parts[^IdGroups..]) : fileName;
    }

    private void ReadNames()
    {
        var path = Path.Combine(home, IndexFile);
        if (!File.Exists(path))
        {
            return;
        }
        var names = new Dictionary<string, string>(StringComparer.Ordinal);
        try
        {
            foreach (var line in TranscriptLines.Read(path))
            {
                if (TranscriptLines.Parse(line) is { } entry && entry[Fields.Id].AsText() is { } id
                    && entry[Fields.ThreadName].AsText() is { Length: > 0 } name)
                {
                    names[id] = name;
                }
            }
            _names = names;
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            // Unreadable while Codex writes it: the names stay as last read.
        }
    }

    public Conversation? Read(ConversationFile file)
    {
        var built = new ConversationBuilder(Agent, file.Session);
        foreach (var root in TranscriptLines.Objects(file.Key, Wanted))
        {
            TranscriptLines.Safely(() =>
            {
                if (root[Fields.Payload] is not JsonObject payload)
                {
                    return;
                }
                var at = TranscriptLines.Time(root[Fields.Timestamp]);
                switch (root[Fields.Type].AsText())
                {
                    case Types.Meta:
                        ReadMeta(payload, built, at);
                        break;
                    case Types.TurnContext:
                        built.Model = payload[Fields.Model].AsText() ?? built.Model;
                        break;
                    case Types.Item when payload[Fields.Type].AsText() == Types.Message:
                        ReadMessage(payload, built, at);
                        break;
                }
            });
        }
        built.Title = _names.GetValueOrDefault(file.Session);
        return built.Build();
    }

    /// <summary>Codex keeps each command with how it ended, on one line.</summary>
    public IReadOnlyList<ConversationStep> StepsBesideTurns(ConversationFile file)
    {
        var steps = new List<ConversationStep>();
        foreach (var root in TranscriptLines.Objects(file.Key, [$"\"type\":\"{Types.Command}\"", $"\"type\":\"{Types.Aborted}\""]))
        {
            TranscriptLines.Safely(() =>
            {
                var at = TranscriptLines.Time(root[Fields.Timestamp]);
                var payload = root[Fields.Payload];
                if (payload?[Fields.Type].AsText() == Types.Aborted)
                {
                    steps.Add(new ConversationStep(ConversationStepKinds.Stopped, "", at));
                }
                else if (payload?[Fields.Item] is JsonObject item && item[Fields.Type].AsText() == Types.Command && item[Fields.ExitCode].AsLong() is 0)
                {
                    steps.AddRange((item[Fields.ParsedCmd] as JsonArray ?? []).OfType<JsonObject>()
                        .SelectMany(c => CommitCommands.Subjects(c[Fields.Cmd].AsText() ?? ""))
                        .Select(subject => new ConversationStep(ConversationStepKinds.Commit, subject, at)));
                }
            });
        }
        return steps;
    }

    private static void ReadMeta(JsonObject payload, ConversationBuilder built, long? at)
    {
        built.Saw(at);
        built.FolderOnce(payload[Fields.Cwd].AsText());
        built.Branch = payload[Fields.Git]?[Fields.Branch].AsText() ?? built.Branch;
        if (payload[Fields.Source].AsText() is { } source && !ByHand.Contains(source))
        {
            built.Background = true;
        }
    }

    private static void ReadMessage(JsonObject payload, ConversationBuilder built, long? at)
    {
        var content = payload[Fields.Content];
        switch (payload[Fields.Role].AsText())
        {
            case Roles.User:
                var asked = TranscriptLines.Words(content, Types.Input);
                built.Add(Speaker.You, asked is not null && asked.StartsWith(AgentsFile, StringComparison.Ordinal) ? null : asked, at);
                break;
            case Roles.Assistant:
                built.Add(Speaker.Agent, TranscriptLines.Words(content, Types.Output), at);
                break;
        }
    }
}
