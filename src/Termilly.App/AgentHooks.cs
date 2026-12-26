using System.IO;
using Fields = Termilly.Shared.HookMessage.Fields;
using System.IO.Pipes;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>
/// An agent event a terminal's hook reported (see Termilly.Agent/Protocol.cs). For PreToolUse and PostToolUse:
/// <see cref="File"/> is the file an edit tool changes, <see cref="Cwd"/> Claude's folder (edit and shell tools), and
/// <see cref="Dirs"/> the folders of the paths a shell command names. For SessionStart: <see cref="Folder"/> the folder
/// the session belongs to, as its shell sees it (also on a server), and <see cref="Source"/> why it started
/// (SessionSources). <see cref="Agent"/> is which agent reported it
/// (AgentKinds). For Account (a server's): the <see cref="Account"/> its session runs on.
/// For PermissionRequest of a shell tool: the <see cref="Command"/> it asks the user to allow, exactly. <see cref="Allowed"/>:
/// a PermissionRequest the hook answers allow, as the terminal allows everything, so nobody is asked.
/// </summary>
internal sealed record AgentEvent(string Pane, string Event, string? Session, string? Tool, string? Message, string? Reason,
    string? File = null, string? Cwd = null, IReadOnlyList<string>? Dirs = null, string? Target = null, Subagent? Subagent = null,
    StatusReport? Status = null, string? Folder = null, string? Prompt = null, string Agent = AgentKinds.Claude, ShellTask? Task = null,
    string? Source = null, ClaudeAccount? Account = null, string? Command = null, bool Allowed = false, string? Reply = null);

/// <summary>
/// A shell command an agent runs in the background: its call (ToolUseId), what it runs and why, and once started the
/// task id it got (Id), which names the file its output goes to (BackgroundTasks).
/// </summary>
internal sealed record ShellTask(string? ToolUseId, string? Command, string? Description, string? Id)
{
    /// <summary>The background shell task of a hook message (see Protocol.Message), or null when it has none.</summary>
    /// <param name="text">Reads a text field of the message.</param>
    public static ShellTask? Of(JsonObject message, Func<JsonObject, string, string?> text) =>
        message[Fields.ShellTask] is JsonObject task && text(task, Fields.ToolUseId) is { } useId
            ? new ShellTask(useId, text(task, Fields.Command), text(task, Fields.Description),
                text(task, Fields.TaskId))
            : null;
}

/// <summary>What Termilly's status line reports (Termilly.Agent/StatusLine.cs): the plan's limits, the context, Claude's cost.</summary>
internal sealed record StatusReport(PlanLimits? Limits, ContextFigures? Context, ClaudeCost? Cost, string? Model = null, string? Effort = null);

/// <summary>Claude's own figure for a session's cost (what /cost shows), and how long it has run.</summary>
internal sealed record ClaudeCost(double Usd, double? DurationMs);

/// <summary>
/// What an event says about a subagent: the one it comes from (AgentId, AgentType), or for an Agent call what it
/// starts (ToolUseId, Description, SubagentType, Background) and, once started, its id (LaunchedId).
/// </summary>
internal sealed record Subagent(string? AgentId, string? AgentType, string? ToolUseId = null, string? Description = null,
    string? SubagentType = null, bool Background = false, string? LaunchedId = null, string? Transcript = null);

/// <summary>One of the plan's usage windows: how much is used (percent) and when it resets (Unix seconds).</summary>
internal sealed record PlanWindow(double Used, long? ResetsAt);

/// <summary>The plan's usage limits from Claude Code's status line (Pro and Max): the 5-hour and weekly windows.</summary>
internal sealed record PlanLimits(PlanWindow? FiveHour, PlanWindow? SevenDay);

/// <summary>Claude Code's own context figures from its status line: percent used, window size, tokens in context.</summary>
internal sealed record ContextFigures(double Used, long Size, long? Tokens);

/// <summary>One text replacement of an Edit or MultiEdit.</summary>
internal sealed record EditReplace(string? Old, string? New, bool ReplaceAll);

/// <summary>
/// The edit itself, which the hook sends after PostToolUse only when the app asks for it (the change preview's
/// "full edit" mode). <see cref="Truncated"/> means a text was too long to pass on.
/// </summary>
internal sealed record EditContent(string Pane, string? Session, string? Tool, string File, string? Cwd,
    IReadOnlyList<EditReplace> Edits, string? Content, string? NewSource, string? Original, bool Truncated);

/// <summary>What the app answers a hook event.</summary>
internal enum HookReply
{
    /// <summary>Not one of this window's panes.</summary>
    Unknown,
    Ok,
    /// <summary>Known, and please send the edit itself (see <see cref="EditContent"/>).</summary>
    SendEdit,
    /// <summary>Known, and the terminal allows everything: Claude Code runs what it asks for (a PermissionRequest).</summary>
    Allow,
}

/// <summary>An answer as the line the hook reads.</summary>
internal static class HookReplyLine
{
    public static string Of(HookReply answer) => answer switch
    {
        HookReply.Ok => HookReplies.Ok,
        HookReply.SendEdit => HookReplies.SendEdit,
        HookReply.Allow => HookReplies.Allow,
        _ => HookReplies.Unknown,
    };
}

/// <summary>
/// Knows what coding agents in Termilly's terminals are doing, from their own hooks rather than from guessing at
/// their output. Claude Code started in a terminal goes through the claude shim in agent\, which adds the hooks in
/// <see cref="ClaudeHookSettings.Write"/>; each hook runs termilly-hook.exe, which sends the event here over a named pipe
/// only this user can open.
/// </summary>
internal sealed class AgentHooks : IDisposable
{
    public const int Version = HookMessage.Version;
    private const int Kb = 1024;
    private const int MaxLine = 64 * Kb;
    /// <summary>How much of a message the reader starts with (it grows up to the message's limit).</summary>
    private const int FirstRead = 16 * Kb;
    /// <summary>
    /// The helper writes "event" right after the version and pane: once this much has arrived, the start says whether
    /// it's an edit, within the first <see cref="KindWindow"/> bytes.
    /// </summary>
    private const int KindCheckAt = 256;
    private const int KindWindow = 512;
    /// <summary>How long an edit message, which carries whole files, may take to arrive.</summary>
    private static readonly TimeSpan EditReadTime = TimeSpan.FromSeconds(5);
    /// <summary>How an edit message's start reads.</summary>
    private static readonly string EditMark = $"\"{Fields.Event}\":\"{HookEvents.Edit}\"";
    /// <summary>The helper's folder next to the app, and the hooks' settings' folder in the data folder.</summary>
    private const string AgentFolder = "agent";
    /// <summary>The longest event name a remote hook may report.</summary>
    private const int MaxRemoteEvent = 40;
    /// <summary>How long to wait before listening again when every pipe instance is busy.</summary>
    private static readonly TimeSpan ListenRetry = TimeSpan.FromSeconds(1);
    /// <summary>
    /// What a remote hook's message loses: files and folders only mean something on this PC. Its status line's limits,
    /// context and cost are its own terminal's, and are kept.
    /// </summary>
    private static readonly string[] LocalOnly = [Fields.File, Fields.Cwd, Fields.Dirs, Fields.Transcript];
    /// <summary>An edit message carries whole files, up to the helper's 8M-character limit per text.</summary>
    private const int MaxEditLine = 40 * Kb * Kb;

    /// <summary>The helper and the claude shim, copied next to the app at build time.</summary>
    public static string AgentDirectory { get; } = Path.Combine(AppContext.BaseDirectory, AgentFolder);

    public static string HookExe => Path.Combine(AgentDirectory, AppPaths.Exe(AgentExecutables.Hook));

    /// <summary>Hooks Termilly adds to Claude Code, regenerated at every start (the app's folder may have moved).</summary>
    public static string ClaudeSettingsPath => Path.Combine(AppPaths.DataDirectory, AgentFolder, AgentFiles.ClaudeSettings);

    /// <summary>Termilly's MCP server for Claude Code (ClaudeMcpConfig), next to the hooks.</summary>
    public static string ClaudeMcpPath => Path.Combine(AppPaths.DataDirectory, AgentFolder, AgentFiles.ClaudeMcp);

    /// <summary>Whether a report is a new session's start: it has no conversation to resume until its first turn.</summary>
    public static bool StartsFresh(AgentEvent e) => e.Event == HookEvents.SessionStart && SessionSources.IsNew(e.Source);

    /// <summary>
    /// What an event means for the pane: working, needs-input, done, error, exited, or idle (an agent is there,
    /// waiting for a prompt). Null for events that don't change anything.
    /// </summary>
    /// <remarks>
    /// PermissionRequest, not Notification's permission_prompt, means "needs you": the notification waits about six
    /// seconds and restarts on every keystroke. AskUserQuestion is Claude asking the user something, so it needs
    /// them too, though no permission is involved.
    /// </remarks>
    public static string? StateFor(AgentEvent e) => e.Event switch
    {
        // A subagent starting or stopping never makes the terminal look busy, done or idle.
        HookEvents.SubagentStart or HookEvents.SubagentStop => null,
        // Codex's Interrupt (Esc) ends the turn without a Stop: it waits for the next prompt.
        HookEvents.SessionStart or HookEvents.Interrupt => AgentStates.Idle,
        HookEvents.PreToolUse when e.Tool is { } tool && tool == AgentDefinitions.Named(e.Agent)?.QuestionTool => AgentStates.NeedsInput,
        HookEvents.UserPromptSubmit or HookEvents.PreToolUse or HookEvents.PostToolUse or HookEvents.PreCompact => AgentStates.Working,
        // Answered allow by the hook: the agent works on, nobody is asked.
        HookEvents.PermissionRequest when e.Allowed => null,
        HookEvents.PermissionRequest => AgentStates.NeedsInput,
        HookEvents.Stop => AgentStates.Done,
        HookEvents.StopFailure => AgentStates.Error,
        HookEvents.SessionEnd => AgentStates.Exited,
        _ => null,
    };

    /// <summary>
    /// The state a listener (a team) hears: an interrupted turn is over, as one that ended by itself is. To a terminal it's
    /// idle, like an agent that only started, but a team's member owes a report after the one and not after the other.
    /// </summary>
    public static string ToListener(AgentEvent e, string state) => e.Event == HookEvents.Interrupt ? AgentStates.Done : state;

    /// <summary>The longest remote hook report taken (base64); the remote hook keeps its own well under this.</summary>
    private const int MaxRemoteReport = 16 * Kb;

    /// <summary>
    /// An event a remote host's hook reported through the terminal (shell/remote/termilly-hook.sh: the event and its
    /// message in base64); null for anything else. Whatever runs in a terminal can print this, so it only ever speaks
    /// for its own terminal: the pane is <paramref name="pane"/>, and it carries no file, folders or transcript, which
    /// only mean something on this PC. Its status line's figures and its account are kept within bounds where they're read.
    /// </summary>
    public static AgentEvent? ParseRemote(string pane, string? hookEvent, string? base64)
    {
        if (string.IsNullOrEmpty(hookEvent) || hookEvent.Length > MaxRemoteEvent || !hookEvent.All(char.IsAsciiLetter) ||
            base64 is null || base64.Length > MaxRemoteReport)
        {
            return null;
        }
        JsonObject message;
        try
        {
            message = base64.Length > 0 && JsonNode.Parse(Convert.FromBase64String(base64)) is JsonObject sent ? sent : new JsonObject();
        }
        catch (Exception e) when (e is FormatException or JsonException)
        {
            message = new JsonObject(); // an unreadable message still reports the event
        }
        foreach (var local in LocalOnly)
        {
            message.Remove(local);
        }
        message[Fields.Version] = Version;
        message[Fields.Pane] = pane;
        message[Fields.Event] = hookEvent;
        return Parse(message.ToJsonString());
    }

    /// <summary>An API request: { v: 1, api: "method", ...arguments }; null for anything else.</summary>
    public static JsonObject? ApiRequest(string? line)
    {
        try
        {
            return !string.IsNullOrWhiteSpace(line) && JsonNode.Parse(line) is JsonObject message &&
                   IsThisVersion(message) && Text(message, ApiFields.Method) is not null
                ? message
                : null;
        }
        catch (Exception e) when (e is JsonException or FormatException or InvalidOperationException)
        {
            return null;
        }
    }

    /// <summary>Reads one hook message; null when it isn't one (wrong version, missing fields, not JSON).</summary>
    public static AgentEvent? Parse(string? line)
    {
        if (string.IsNullOrWhiteSpace(line))
        {
            return null;
        }
        try
        {
            if (JsonNode.Parse(line) is not JsonObject message || !IsThisVersion(message) ||
                Text(message, Fields.Pane) is not { } pane || Text(message, Fields.Event) is not { } hookEvent)
            {
                return null;
            }
            // An agent this version doesn't know (a newer Termilly's, on a server) says nothing it could show rightly.
            if (AgentDefinitions.Named(Text(message, Fields.Agent)) is not { } agent)
            {
                return null;
            }
            return new AgentEvent(pane, hookEvent, Text(message, Fields.Session), Text(message, Fields.Tool), Text(message, Fields.Message),
                Text(message, Fields.Reason), Text(message, Fields.File), Text(message, Fields.Cwd), Folders(message),
                Text(message, Fields.Target), SubagentOf(message), AgentStatus.Of(message), Text(message, Fields.Folder),
                Text(message, Fields.Prompt) is { } prompt && prompt.Length <= Termilly.Shared.HookMessage.MaxPrompt + 1 ? prompt : null,
                agent.Id, ShellTask.Of(message, Text),
                Text(message, Fields.Source), ClaudeAccount.Of(message),
                Text(message, Fields.Command) is { } command && command.Length <= Termilly.Shared.HookMessage.MaxAskedCommand ? command : null,
                Reply: Text(message, Fields.Reply) is { } reply && reply.Length <= AgentReplies.MaxChars + 1 ? reply : null);
        }
        catch (Exception e) when (e is JsonException or FormatException or InvalidOperationException)
        {
            return null;
        }
    }

    /// <summary>Reads an edit message ({ event: "Edit", file, edit: {...} }); null for anything else.</summary>
    public static EditContent? ParseEdit(string? line)
    {
        if (string.IsNullOrWhiteSpace(line))
        {
            return null;
        }
        try
        {
            if (JsonNode.Parse(line) is not JsonObject message || !IsThisVersion(message) ||
                Text(message, Fields.Event) != HookEvents.Edit || Text(message, Fields.Pane) is not { } pane ||
                Text(message, Fields.File) is not { } file || message[Fields.Edit] is not JsonObject edit)
            {
                return null;
            }
            var edits = new List<EditReplace>();
            foreach (var item in edit[Fields.Edits] as JsonArray ?? [])
            {
                if (item is JsonObject change)
                {
                    edits.Add(new EditReplace(Raw(change, Fields.Old), Raw(change, Fields.New), Flag(change, Fields.ReplaceAll)));
                }
            }
            return new EditContent(pane, Text(message, Fields.Session), Text(message, Fields.Tool), file, Text(message, Fields.Cwd),
                edits, Raw(edit, Fields.Content), Raw(edit, Fields.NewSource), Raw(edit, Fields.Original), Flag(edit, Fields.Truncated));
        }
        catch (Exception e) when (e is JsonException or FormatException or InvalidOperationException)
        {
            return null;
        }
    }

    /// <summary>The folders a shell command names ("dirs"), at most ten; null when there are none.</summary>
    private static List<string>? Folders(JsonObject message)
    {
        var folders = (message[Fields.Dirs] as JsonArray ?? [])
            .Select(d => d is JsonValue v && v.TryGetValue<string>(out var text) && text.Length is > 0 and <= HookMessage.MaxPath ? text : null)
            .OfType<string>().Take(HookMessage.MaxFolders).ToList();
        return folders.Count > 0 ? folders : null;
    }

    // Unlike Text, an empty string is kept: an edit can replace text with nothing.
    private static string? Raw(JsonObject message, string name) =>
        message[name] is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;

    private static string? Text(JsonObject message, string name) =>
        message[name] is JsonValue value && value.TryGetValue<string>(out var text) && text.Length > 0 ? text : null;

    private static bool Flag(JsonObject message, string name) =>
        message[name] is JsonValue value && value.TryGetValue<bool>(out var flag) && flag;

    /// <summary>A message for this version of the hook (an older helper left running speaks another).</summary>
    private static bool IsThisVersion(JsonObject message) =>
        message[Fields.Version].AsInt() == Version;

    /// <summary>The subagent fields of a message (see Protocol.Message), or null when it has none.</summary>
    private static Subagent? SubagentOf(JsonObject message)
    {
        var agentId = Text(message, Fields.AgentId);
        var toolUseId = Text(message, Fields.ToolUseId);
        if (agentId is null && toolUseId is null)
        {
            return null;
        }
        return new Subagent(agentId, Text(message, Fields.AgentType), toolUseId, Text(message, Fields.Description),
            Text(message, Fields.SubagentType), Flag(message, Fields.Background), Text(message, Fields.LaunchedId), Text(message, Fields.Transcript));
    }

    private readonly Func<AgentEvent, HookReply> _received;
    private readonly Func<JsonObject, Task<JsonObject>>? _api;
    private readonly Action<EditContent>? _edit;
    private readonly IAllowEverything? _allowed;
    private readonly IAgentGuides? _guides;
    private readonly CancellationTokenSource _stop = new();

    /// <param name="received">Called on a pool thread for every event, before the hook gets its answer.</param>
    /// <param name="api">Answers API requests ({ api: method, ... }) from the termilly command and MCP server.</param>
    /// <param name="edit">Gets the edits that <paramref name="received"/> asked for with <see cref="HookReply.SendEdit"/>.</param>
    /// <param name="allowed">Terminals whose Claude Code's permission requests are answered allow.</param>
    /// <param name="guides">What a starting agent is told besides the user's prompt.</param>
    public AgentHooks(Func<AgentEvent, HookReply> received, string? pipeName = null,
        Func<JsonObject, Task<JsonObject>>? api = null, Action<EditContent>? edit = null, IAllowEverything? allowed = null, IAgentGuides? guides = null)
    {
        _received = received;
        _api = api;
        _edit = edit;
        _allowed = allowed;
        _guides = guides;
        PipeName = PipeFor(pipeName);
        _ = Task.Run(AcceptAsync);
    }

    /// <summary>The pipe a window's hooks listen on: the background host's when it keeps the shells, else the window's own.</summary>
    public static string PipeFor(string? fixedName) => fixedName ?? PipeNames.ForProcess(Environment.ProcessId);

    /// <param name="received">Called on a pool thread for every event; returns whether the pane is one of this window's.</param>
    public AgentHooks(Func<AgentEvent, bool> received, string? pipeName = null, Func<JsonObject, Task<JsonObject>>? api = null)
        : this(e => received(e) ? HookReply.Ok : HookReply.Unknown, pipeName, api)
    {
    }

    /// <summary>One pipe per Termilly window, so a second instance (or a test run) gets its own events.</summary>
    public string PipeName { get; }

    private async Task AcceptAsync()
    {
        while (!_stop.IsCancellationRequested)
        {
            NamedPipeServerStream server;
            try
            {
                server = new NamedPipeServerStream(
                    PipeName, PipeDirection.InOut, NamedPipeServerStream.MaxAllowedServerInstances,
                    PipeTransmissionMode.Byte, PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
            }
            catch (IOException)
            {
                await Task.Delay(ListenRetry).ConfigureAwait(false); // all instances busy, or the name was taken: try again
                continue;
            }

            try
            {
                await server.WaitForConnectionAsync(_stop.Token).ConfigureAwait(false);
            }
            catch (Exception e) when (e is OperationCanceledException or IOException)
            {
                await server.DisposeAsync().ConfigureAwait(false);
                continue;
            }
            _ = Task.Run(() => HandleAsync(server));
        }
    }

    private async Task HandleAsync(NamedPipeServerStream server)
    {
        await using (server.ConfigureAwait(false))
        {
            try
            {
                using var cancel = CancellationTokenSource.CreateLinkedTokenSource(_stop.Token);
                cancel.CancelAfter(PipeTimeouts.Read);
                var line = await ReadLineAsync(server, cancel).ConfigureAwait(false);
                string reply;
                AgentEvent? guided = null;
                if (ApiRequest(line) is { } request && _api is not null)
                {
                    // The page may need a moment; typing (send, snippet) may wait for the user to say yes on production.
                    cancel.CancelAfter(PipeTimeouts.ForApi(request[ApiFields.Method]?.ToString()));
                    reply = (await _api(request).ConfigureAwait(false)).ToJsonString();
                }
                else if (ParseEdit(line) is { } edit)
                {
                    _edit?.Invoke(edit);
                    reply = HookReplies.Ok;
                }
                else
                {
                    var e = Parse(line);
                    var answer = e is null ? HookReply.Unknown : Answer(e);
                    reply = HookReplyLine.Of(answer);
                    if (e is not null && answer == HookReply.Ok && _guides is not null && await _guides.ForAsync(e).ConfigureAwait(false) is { } text)
                    {
                        (guided, reply) = (e, HookReplies.WithContext(text));
                    }
                }
                await server.WriteAsync(Encoding.UTF8.GetBytes(reply + "\n"), cancel.Token).ConfigureAwait(false);
                await server.FlushAsync(cancel.Token).ConfigureAwait(false);
                _guides?.Given(guided);
            }
            catch (Exception e) when (e is IOException or OperationCanceledException or ObjectDisposedException)
            {
                // The hook gave up or the window is closing; the next event will tell.
            }
        }
    }

    /// <summary>
    /// What a hook event is answered. A permission request from a terminal that allows everything is answered allow (once
    /// the window knows the terminal), when its agent's hook can be answered so; Codex's approvals are answered elsewhere,
    /// and every other event as before. A question or a plan comes as a permission request too, and waits for the user.
    /// </summary>
    private HookReply Answer(AgentEvent e)
    {
        var allow = e.Event == HookEvents.PermissionRequest && _allowed?.Allows(e.Pane) == true
            && AgentDefinitions.Named(e.Agent) is { PermissionAllow: not null } agent && !agent.AsksUser(e.Tool);
        var reply = _received(allow ? e with { Allowed = true } : e);
        return allow && reply != HookReply.Unknown ? HookReply.Allow : reply;
    }

    /// <summary>
    /// Reads up to the first newline. Anything longer than 64 KB is not one of ours, except an edit message, which
    /// carries whole files and gets up to 40 MB and more time.
    /// </summary>
    private static async Task<string?> ReadLineAsync(Stream stream, CancellationTokenSource cancel)
    {
        var buffer = new byte[FirstRead];
        var length = 0;
        var max = MaxLine;
        var checkedKind = false;
        while (true)
        {
            if (length == buffer.Length)
            {
                if (length >= max)
                {
                    return null;
                }
                Array.Resize(ref buffer, Math.Min(buffer.Length * 2, max));
            }
            var read = await stream.ReadAsync(buffer.AsMemory(length), cancel.Token).ConfigureAwait(false);
            if (read == 0)
            {
                return length < max ? Encoding.UTF8.GetString(buffer, 0, length) : null;
            }
            var newline = Array.IndexOf(buffer, (byte)'\n', length, read);
            length += read;
            if (newline >= 0)
            {
                return Encoding.UTF8.GetString(buffer, 0, newline);
            }
            // The helper writes "event" right after the version and pane, so it is always near the start.
            if (!checkedKind && length >= KindCheckAt)
            {
                checkedKind = true;
                if (Encoding.UTF8.GetString(buffer, 0, Math.Min(length, KindWindow)).Contains(EditMark, StringComparison.Ordinal))
                {
                    max = MaxEditLine;
                    cancel.CancelAfter(EditReadTime);
                }
            }
        }
    }

    // The token source isn't disposed: the accept loop may still be reading its token as it winds down.
    public void Dispose()
    {
        _stop.Cancel();
        PipeFiles.Remove(PipeName); // off Windows its socket file, which a quitting process may leave behind
    }
}
