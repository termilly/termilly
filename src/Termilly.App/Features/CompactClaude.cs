using System.IO;
using System.Text.Json.Nodes;
using Termilly.Desktop.Services;
using Termilly.Desktop.Messaging;
using Termilly.Shared;

namespace Termilly.Desktop.Features;

/// <summary>
/// A Claude Code transcript (~/.claude/projects/&lt;folder&gt;/&lt;session&gt;.jsonl) read for the compact view: the user's
/// prompts, Claude's words and thinking, a line per tool (its result fills the line in when it lands), and the end of
/// each turn. A subagent's own steps (sidechain lines) and Claude Code's bookkeeping are left out.
/// </summary>
internal sealed class CompactClaude : ICompactReader
{
    private static class Fields
    {
        public const string Type = "type";
        public const string Subtype = "subtype";
        public const string Message = "message";
        public const string Content = "content";
        public const string Text = "text";
        public const string Thinking = "thinking";
        public const string Name = "name";
        public const string Input = "input";
        public const string Id = "id";
        public const string ToolUseId = "tool_use_id";
        public const string IsError = "is_error";
        public const string IsSidechain = "isSidechain";
        public const string IsMeta = "isMeta";
        public const string IsCompactSummary = "isCompactSummary";
        public const string Uuid = "uuid";
        public const string Cwd = "cwd";
        public const string DurationMs = "durationMs";
        public const string ToolUseResult = "toolUseResult";
        public const string Timestamp = "timestamp";
        public const string FilePath = "file_path";
        public const string StopReason = "stop_reason";
    }

    private static class Types
    {
        public const string User = "user";
        public const string Assistant = "assistant";
        public const string System = "system";
        public const string TurnDuration = "turn_duration";
        /// <summary>A slash command the user ran, or what it printed (newer Claude Code writes these as system lines).</summary>
        public const string LocalCommand = "local_command";
        public const string ToolUse = "tool_use";
        public const string ToolResult = "tool_result";
        /// <summary>A stop reason that says the message goes on (to its tool calls, or a server tool's pause).</summary>
        public const string PauseTurn = "pause_turn";
    }

    /// <summary>How Claude Code marks a turn the user stopped, at the start of the user line it writes.</summary>
    private const string InterruptedMark = "[Request interrupted";
    /// <summary>A slash command the user typed is written as tags; its name is in this one.</summary>
    private const string CommandNameOpen = "<command-name>";
    private const string CommandNameClose = "</command-name>";
    /// <summary>What a slash command printed is written inside this tag.</summary>
    private const string CommandOutputOpen = "<local-command-stdout>";
    private const string CommandOutputClose = "</local-command-stdout>";

    /// <summary>Lines worth parsing say one of these; the rest (requests, snapshots, settings) are passed over unread.</summary>
    private static readonly byte[][] Wanted = ["\"type\":\"user\""u8.ToArray(), "\"type\":\"assistant\""u8.ToArray(), "\"turn_duration\""u8.ToArray(), "\"local_command\""u8.ToArray()];

    /// <summary>A plan's text is cut to this for the card (the terminal and the plan's file have it all).</summary>
    private const int MaxPlan = 20000;
    /// <summary>Claude Code writes its plan in plan mode to a file of its own, in a folder by this name.</summary>
    private const string PlansFolder = "/.claude/plans/";

    /// <summary>The plan file Claude wrote or edited last: the plan it then asks the user to approve.</summary>
    private string? _plan;
    /// <summary>The plan approval (ExitPlanMode) that waits for its answer, and its plan's file.</summary>
    private (string Call, string? File)? _asking;

    /// <summary>The calls waiting for their results, by id; a call leaves once its result is read.</summary>
    private readonly Dictionary<string, ClaudeCall> _calls = new(StringComparer.Ordinal);

    public void Read(ReadOnlySpan<byte> line, CompactLog log)
    {
        if (!Wants(line) || CompactJson.Parse(line) is not { } root || root[Fields.IsSidechain].AsBool() == true)
        {
            return;
        }
        var key = root[Fields.Uuid].AsText();
        if (key is null)
        {
            return;
        }
        var cwd = root[Fields.Cwd].AsText();
        var at = CompactSteps.Millis(root[Fields.Timestamp].AsText());
        switch (root[Fields.Type].AsText())
        {
            case Types.Assistant:
                ReadAssistant(root, key, cwd, at, log);
                break;
            case Types.User when root[Fields.IsMeta].AsBool() != true && root[Fields.IsCompactSummary].AsBool() != true:
                ReadUser(root, key, at, log);
                break;
            case Types.System when root[Fields.Subtype].AsText() == Types.TurnDuration && root[Fields.DurationMs].AsLong() is { } ms:
                log.Put(new CompactLine(key, CompactKinds.End, "", Detail: CompactText.Duration(ms)));
                break;
            case Types.System when root[Fields.Subtype].AsText() == Types.LocalCommand && root[Fields.IsMeta].AsBool() != true:
                ReadCommand(root[Fields.Content].AsText() ?? "", key, at, log);
                break;
        }
    }

    /// <summary>
    /// Whether a message's words are Claude's answer: it stopped for good (end_turn, a stop sequence, its token limit), not
    /// to call a tool; null when the transcript doesn't say.
    /// </summary>
    internal static bool? IsFinal(string? stopReason) => stopReason switch
    {
        null => null,
        Types.ToolUse or Types.PauseTurn => false,
        _ => true,
    };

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

    /// <summary>Claude's words, thinking and tool calls: a line each.</summary>
    private void ReadAssistant(JsonObject root, string key, string? cwd, long? at, CompactLog log)
    {
        if (root[Fields.Message]?[Fields.Content] is not JsonArray blocks)
        {
            return;
        }
        var final = IsFinal(root[Fields.Message]?[Fields.StopReason].AsText());
        var i = 0;
        foreach (var block in blocks.OfType<JsonObject>())
        {
            var part = $"{key}:{i++}";
            switch (block[Fields.Type].AsText())
            {
                case Fields.Text when block[Fields.Text].AsText() is { } text && !string.IsNullOrWhiteSpace(text):
                    log.Put(CompactText.Words(part, CompactKinds.Reply, text, final, at));
                    break;
                case Fields.Thinking when block[Fields.Thinking].AsText() is { } thought && !string.IsNullOrWhiteSpace(thought):
                    log.Put(CompactText.Words(part, CompactKinds.Thinking, thought));
                    break;
                case Types.ToolUse when block[Fields.Id].AsText() is { } id && block[Fields.Name].AsText() is { } name:
                    // A line whose result came already (the transcript repeats a call) keeps it.
                    if (log.Find(id) is not { Done: true })
                    {
                        var input = block[Fields.Input] as JsonObject;
                        var call = ClaudeToolLine.Call(name, input, cwd) with { At = CompactSteps.Time(root[Fields.Timestamp].AsText()) };
                        _calls[id] = call;
                        NotePlan(name, input);
                        if (name == ClaudeTools.ExitPlanMode)
                        {
                            _asking = (id, _plan);
                        }
                        log.Put(new CompactLine(id, CompactKinds.Tool, call.Subject, call.Verb, Done: false, Questions: call.Questions, Plan: call.Plan, Step: new CompactStep(StartedAt: call.At?.ToUnixTimeMilliseconds())));
                        ForgetLost(log);
                    }
                    break;
            }
        }
    }

    /// <summary>A Write or Edit of a file in Claude Code's plans folder: the plan it will ask about.</summary>
    private void NotePlan(string name, JsonObject? input)
    {
        if (name is ClaudeTools.Write or ClaudeTools.Edit && input?[Fields.FilePath].AsText() is { } path
            && path.Replace('\\', '/').Contains(PlansFolder, StringComparison.OrdinalIgnoreCase))
        {
            _plan = path;
        }
    }

    /// <summary>
    /// After a read: the plan approval that still waits gets its plan, read from its file now. Only that one: earlier
    /// approvals in the transcript have their answers, and their files may hold a later plan.
    /// </summary>
    public void Settle(CompactLog log)
    {
        if (_asking is not ({ } call, { } file) || log.Find(call) is not { Done: false, Body: null } line)
        {
            return;
        }
        _asking = null;
        if (PlanText(file) is { } plan)
        {
            log.Put(line with { Body = plan });
        }
    }

    /// <summary>A plan's text, at most <see cref="MaxPlan"/> characters of it; null when it can't be read.</summary>
    private static string? PlanText(string file)
    {
        try
        {
            using var reader = new StreamReader(file);
            var buffer = new char[MaxPlan + 1];
            var read = reader.ReadBlock(buffer, 0, buffer.Length);
            return CompactText.Cut(new string(buffer, 0, read).Trim(), MaxPlan);
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            return null;
        }
    }

    /// <summary>
    /// Calls whose result never came (a turn stopped mid-call) are forgotten once there are more waiting than the view
    /// keeps lines: those whose line is gone.
    /// </summary>
    private void ForgetLost(CompactLog log)
    {
        if (_calls.Count <= CompactLimits.MaxLines)
        {
            return;
        }
        foreach (var lost in _calls.Keys.Where(k => log.Find(k) is null).ToList())
        {
            _calls.Remove(lost);
        }
    }

    /// <summary>What the user typed (a prompt, or a slash command), a turn they stopped, or tools' results.</summary>
    private void ReadUser(JsonObject root, string key, long? at, CompactLog log)
    {
        var content = root[Fields.Message]?[Fields.Content];
        if (content is JsonArray blocks && blocks.OfType<JsonObject>().Any(b => b[Fields.Type].AsText() == Types.ToolResult))
        {
            foreach (var result in blocks.OfType<JsonObject>().Where(b => b[Fields.Type].AsText() == Types.ToolResult))
            {
                ReadResult(result, root, log);
            }
            return;
        }
        var text = CompactJson.Texts(content, Fields.Text).Trim();
        if (text.StartsWith(InterruptedMark, StringComparison.Ordinal))
        {
            log.Put(new CompactLine(key, CompactKinds.Interrupted, ""));
        }
        else if (Prompt(text) is { } prompt && PastedText.Unwrap(prompt) is { Length: > 0 } shown)
        {
            log.Put(CompactText.Words(key, CompactKinds.Prompt, shown, at: at) with { Pictures = PictureLines.Count(ClaudePictures.In(content)) });
        }
    }

    /// <summary>A slash command by its name, or what it printed.</summary>
    private static void ReadCommand(string text, string key, long? at, CompactLog log)
    {
        text = text.Trim();
        // Only a line that is output: a command's arguments may hold the tag too.
        var end = text.LastIndexOf(CommandOutputClose, StringComparison.Ordinal);
        if (text.StartsWith(CommandOutputOpen, StringComparison.Ordinal) && end >= CommandOutputOpen.Length)
        {
            if (CompactSteps.Plain(text[CommandOutputOpen.Length..end]).Trim() is { Length: > 0 } output)
            {
                log.Put(CompactText.Words(key, CompactKinds.Reply, output, at: at));
            }
        }
        else if (Prompt(text) is { Length: > 0 } command)
        {
            log.Put(CompactText.Words(key, CompactKinds.Prompt, command, at: at));
        }
    }

    /// <summary>The prompt as the user wrote it; a slash command by its name; Claude Code's own notes (tags) none.</summary>
    private static string? Prompt(string text)
    {
        if (!text.StartsWith('<') || PastedText.Leads(text))
        {
            return text;
        }
        var start = text.IndexOf(CommandNameOpen, StringComparison.Ordinal);
        var end = text.IndexOf(CommandNameClose, StringComparison.Ordinal);
        return start >= 0 && end > start ? text[(start + CommandNameOpen.Length)..end].Trim() : null;
    }

    /// <summary>A tool's result: its line says what came of it, or why it failed.</summary>
    private void ReadResult(JsonObject result, JsonObject root, CompactLog log)
    {
        if (result[Fields.ToolUseId].AsText() is not { } id || !_calls.Remove(id, out var call))
        {
            return;
        }
        if (_asking?.Call == id)
        {
            _asking = null;
        }
        var failed = result[Fields.IsError].AsBool() == true;
        var output = CompactJson.Texts(result[Fields.Content]);
        var details = root[Fields.ToolUseResult] as JsonObject;
        var took = CompactSteps.Took(call.At, CompactSteps.Time(root[Fields.Timestamp].AsText()));
        var line = failed
            ? new CompactLine(id, CompactKinds.Tool, call.Subject, call.Verb, CompactText.Reason(output), Failed: true)
            : ClaudeToolLine.Result(id, call, details, output);
        log.Put(line with { Step = ClaudeToolLine.Step(call, details, output, failed, took) });
    }
}
