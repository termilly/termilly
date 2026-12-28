using System.Text.Json.Nodes;
using Termilly.Desktop.Messaging;

namespace Termilly.Desktop.Features;

/// <summary>
/// A GitHub Copilot session (session-state/&lt;session&gt;/events.jsonl) read for the compact view: the user's prompts, its
/// words, its tools (shell commands, files viewed, patches, web fetches, MCP calls) from the moment each starts to the
/// moment it completes, the end of each prompt's answer, and an abort.
/// </summary>
internal sealed class CompactCopilot : ICompactReader
{
    private static class Fields
    {
        public const string Type = "type";
        public const string Data = "data";
        public const string Timestamp = "timestamp";
        public const string Context = "context";
        public const string Cwd = "cwd";
        public const string Content = "content";
        public const string MessageId = "messageId";
        public const string Phase = "phase";
        public const string TurnId = "turnId";
        public const string InteractionId = "interactionId";
        public const string ToolCallId = "toolCallId";
        public const string ToolName = "toolName";
        public const string ToolTitle = "toolTitle";
        public const string Arguments = "arguments";
        public const string McpServer = "mcpServerName";
        public const string McpTool = "mcpToolName";
        public const string Success = "success";
        public const string Result = "result";
        public const string ShellExecution = "shellExecution";
        public const string ExitCode = "exitCode";
        public const string Command = "command";
        public const string Path = "path";
        public const string Url = "url";
        public const string Message = "message";
        public const string Attachments = "attachments";
    }

    private static class Types
    {
        public const string Start = "session.start";
        public const string Resume = "session.resume";
        public const string User = "user.message";
        public const string Assistant = "assistant.message";
        public const string ToolStart = "tool.execution_start";
        public const string ToolDone = "tool.execution_complete";
        public const string TurnEnd = "assistant.turn_end";
        public const string Abort = "abort";
    }

    /// <summary>Copilot's tools, by name: the shells (one per platform), and the ones the view sorts.</summary>
    private static class Tools
    {
        public static readonly string[] Shells = ["powershell", "bash", "sh", "shell"];
        public const string View = "view";
        public const string ApplyPatch = "apply_patch";
        public const string WebFetch = "web_fetch";
        public const string AskUser = "ask_user";
        public static readonly string[] Searches = ["grep", "glob", "rg", "lexical_code_search", "semantic_code_search"];
    }

    private const string FinalAnswer = "final_answer";
    private const string Commentary = "commentary";
    /// <summary>The line a shell's answer ends with, which says nothing the line doesn't.</summary>
    private const string ShellMark = "<shellId:";
    private static readonly string[] SearchFields = ["pattern", "query", "glob"];

    private static readonly byte[][] Wanted =
    [
        "\"type\":\"session.start\""u8.ToArray(), "\"type\":\"session.resume\""u8.ToArray(), "\"type\":\"user.message\""u8.ToArray(),
        "\"type\":\"assistant.message\""u8.ToArray(), "\"type\":\"tool.execution_"u8.ToArray(), "\"type\":\"assistant.turn_end\""u8.ToArray(),
        "\"type\":\"abort\""u8.ToArray(),
    ];

    /// <summary>A tool that started: what it was and when.</summary>
    private sealed record Started(string Name, JsonNode? Arguments, long? At, string Subject, string Verb);

    private readonly Dictionary<string, Started> _tools = [];
    private readonly Dictionary<string, long> _asked = [];
    private string? _cwd;
    /// <summary>The prompt whose answer was just written in full: the turn that ends next ends it.</summary>
    private string? _answered;

    public void Read(ReadOnlySpan<byte> line, CompactLog log)
    {
        if (!Wants(line) || CompactJson.Parse(line) is not { } root || root[Fields.Data] is not JsonObject data)
        {
            return;
        }
        var at = CompactSteps.Millis(root[Fields.Timestamp].AsText());
        switch (root[Fields.Type].AsText())
        {
            case Types.Start or Types.Resume:
                _cwd = data[Fields.Context]?[Fields.Cwd].AsText() ?? _cwd;
                break;
            case Types.User when data[Fields.MessageId].AsText() is { } id:
                if (data[Fields.InteractionId].AsText() is { } asked && at is { } time)
                {
                    _asked[asked] = time;
                }
                Words(log, id, CompactKinds.Prompt, data[Fields.Content].AsText(), null, at, PictureLines.Count(CopilotPictures.In(data[Fields.Attachments])));
                break;
            case Types.Assistant when data[Fields.MessageId].AsText() is { } id:
                var final = data[Fields.Phase].AsText() switch
                {
                    FinalAnswer => true,
                    Commentary => false,
                    _ => (bool?)null,
                };
                _answered = final == true ? data[Fields.InteractionId].AsText() : _answered;
                Words(log, id, CompactKinds.Reply, data[Fields.Content].AsText(), final, at);
                break;
            case Types.ToolStart:
                ToolStarted(data, at, log);
                break;
            case Types.ToolDone:
                ToolDone(data, at, log);
                break;
            case Types.TurnEnd when _answered is { } prompt:
                _answered = null;
                var took = _asked.TryGetValue(prompt, out var from) && at is { } to ? CompactText.Duration(to - from) : null;
                log.Put(new CompactLine($"end:{prompt}", CompactKinds.End, "", Detail: took));
                break;
            case Types.Abort:
                log.Put(new CompactLine($"aborted:{root[Fields.Timestamp].AsText()}", CompactKinds.Interrupted, ""));
                break;
        }
    }

    private static bool Wants(ReadOnlySpan<byte> line)
    {
        foreach (var mark in Wanted)
        {
            if (line.IndexOf(mark) >= 0)
            {
                return true;
            }
        }
        return false;
    }

    private static void Words(CompactLog log, string id, string kind, string? text, bool? final, long? at, int? pictures = null)
    {
        if (!string.IsNullOrWhiteSpace(text))
        {
            log.Put(CompactText.Words(id, kind, text, final, at) with { Pictures = pictures });
        }
    }

    private void ToolStarted(JsonObject data, long? at, CompactLog log)
    {
        if (data[Fields.ToolCallId].AsText() is not { } id || data[Fields.ToolName].AsText() is not { } name)
        {
            return;
        }
        var args = data[Fields.Arguments];
        var (verb, subject) = Describe(name, args, data);
        _tools[id] = new Started(name, args, at, subject, verb);
        if (name == Tools.ApplyPatch)
        {
            foreach (var file in CopilotPatch.Parse(args.AsText()))
            {
                log.Put(new CompactLine($"{id}:{file.Path}", CompactKinds.Tool, CompactText.Relative(file.Path, _cwd), file.Kind == PatchKind.Add ? CompactVerbs.Write : CompactVerbs.Edit, Done: false));
            }
            return;
        }
        log.Put(new CompactLine(id, CompactKinds.Tool, subject, verb, Done: false, Step: new CompactStep(StartedAt: at)));
    }

    /// <summary>What a tool is called in the view and what it was given.</summary>
    private (string Verb, string Subject) Describe(string name, JsonNode? args, JsonObject data)
    {
        if (data[Fields.McpServer].AsText() is { } server)
        {
            return (CompactVerbs.Mcp, $"{server}: {data[Fields.McpTool].AsText() ?? name}");
        }
        if (Tools.Shells.Contains(name))
        {
            var command = CompactText.FirstLine(args?[Fields.Command].AsText());
            return (CompactText.CommandVerb(command), command);
        }
        return name switch
        {
            Tools.View => (CompactVerbs.Read, CompactText.Relative(args?[Fields.Path].AsText(), _cwd)),
            Tools.WebFetch => (CompactVerbs.Web, CompactText.Cut(args?[Fields.Url].AsText() ?? "", CompactText.MaxSubject)),
            Tools.AskUser => (CompactVerbs.Ask, CompactText.FirstLine(args?[Fields.Message].AsText())),
            _ when Tools.Searches.Contains(name) => (CompactVerbs.Search, CompactText.FirstLine(SearchFields.Select(f => args?[f].AsText()).FirstOrDefault(s => s is not null))),
            _ => (CompactVerbs.Tool, data[Fields.ToolTitle].AsText() ?? name),
        };
    }

    private void ToolDone(JsonObject data, long? at, CompactLog log)
    {
        if (data[Fields.ToolCallId].AsText() is not { } id || !_tools.Remove(id, out var tool))
        {
            return;
        }
        var failed = data[Fields.Success].AsBool() == false || data[Fields.ShellExecution]?[Fields.ExitCode].AsLong() is not (null or 0);
        var output = Output(data[Fields.Result]?[Fields.Content].AsText());
        var took = CompactSteps.Took(tool.At is { } from ? DateTimeOffset.FromUnixTimeMilliseconds(from) : null, at is { } to ? DateTimeOffset.FromUnixTimeMilliseconds(to) : null);
        if (tool.Name == Tools.ApplyPatch)
        {
            PatchDone(id, tool, failed, took, log);
            return;
        }
        var detail = failed ? CompactText.Failed : Detail(tool, output);
        var step = failed || tool.Verb is CompactVerbs.Run or CompactVerbs.Test
            ? CompactSteps.Command(tool.Arguments?[Fields.Command].AsText(), tool.Subject, output, took)
            : new CompactStep(Took: took);
        log.Put(new CompactLine(id, CompactKinds.Tool, tool.Subject, tool.Verb, detail, failed, Step: step));
    }

    private static string Detail(Started tool, string? output) => tool.Verb switch
    {
        CompactVerbs.Read => CompactText.LineCount(CompactText.Lines(output)),
        CompactVerbs.Search => CompactText.HitCount(CompactText.Entries(output)),
        CompactVerbs.Run or CompactVerbs.Test => CompactText.Output(tool.Arguments?[Fields.Command].AsText() ?? "", output),
        CompactVerbs.Ask => CompactText.FirstLine(output),
        _ => CompactText.Done,
    };

    /// <summary>A shell's answer without the line that closes it.</summary>
    private static string? Output(string? content)
    {
        var at = content?.LastIndexOf(ShellMark, StringComparison.Ordinal) ?? -1;
        return at < 0 ? content : content![..at].TrimEnd();
    }

    private void PatchDone(string id, Started tool, bool failed, string? took, CompactLog log)
    {
        foreach (var file in CopilotPatch.Parse(tool.Arguments.AsText()))
        {
            var (verb, detail) = file.Kind switch
            {
                PatchKind.Add => (CompactVerbs.Write, $"new · {CompactText.LineCount(file.Added)}"),
                PatchKind.Delete => (CompactVerbs.Edit, CompactText.Deleted),
                _ => (CompactVerbs.Edit, CompactText.Changes(file.Added, file.Removed) ?? CompactText.Changed),
            };
            var lines = file.Kind == PatchKind.Add ? CompactSteps.Added(string.Join('\n', file.Diff.Select(l => l.Length > 0 ? l[1..] : l))) : file.Diff;
            log.Put(new CompactLine($"{id}:{file.Path}", CompactKinds.Tool, CompactText.Relative(file.Path, _cwd), verb, failed ? CompactText.Failed : detail, failed,
                Step: failed || file.Kind == PatchKind.Delete ? null : CompactSteps.Edit(lines, took)));
        }
    }
}
