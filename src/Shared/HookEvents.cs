namespace Termilly.Shared;

/// <summary>
/// The Claude Code hook events Termilly listens to (ClaudeHookSettings adds a hook for each), and the two messages of
/// its own that travel the same way: a status line report and the edit the change preview asks for.
/// </summary>
internal static class HookEvents
{
    public const string SessionStart = "SessionStart";
    public const string UserPromptSubmit = "UserPromptSubmit";
    public const string PreToolUse = "PreToolUse";
    public const string PostToolUse = "PostToolUse";
    public const string PermissionRequest = "PermissionRequest";
    public const string PreCompact = "PreCompact";
    public const string Stop = "Stop";
    public const string StopFailure = "StopFailure";
    public const string SessionEnd = "SessionEnd";
    public const string SubagentStart = "SubagentStart";
    public const string SubagentStop = "SubagentStop";
    /// <summary>Codex: the user interrupted a turn (Esc); no Stop follows it.</summary>
    public const string Interrupt = "Interrupt";

    /// <summary>Termilly's status line reporting the plan's limits, the context and the cost (Termilly.Agent/StatusLine.cs).</summary>
    public const string StatusLine = "StatusLine";
    /// <summary>Claude's edit itself, sent after PostToolUse when the change preview asks for it.</summary>
    public const string Edit = "Edit";
    /// <summary>
    /// A server's Claude: the account its session runs on (shell/remote/termilly-hook.sh, after SessionStart), so
    /// terminals on one account share its plan limits.
    /// </summary>
    public const string Account = "Account";
    /// <summary>An agent without hooks (OpenCode) is about to start: its shim asks for the guides it starts with.</summary>
    public const string Guides = "Guides";

    /// <summary>The Claude Code events, with whether each is about a tool (a tool event's hook needs a matcher).</summary>
    public static readonly IReadOnlyList<(string Event, bool Tools)> Claude =
    [
        (SessionStart, false), (UserPromptSubmit, false), (PreToolUse, true), (PostToolUse, true),
        (PermissionRequest, true), (PreCompact, false), (Stop, false), (StopFailure, false), (SessionEnd, false),
        (SubagentStart, false), (SubagentStop, false),
    ];

    /// <summary>
    /// The Codex events, with whether each is about a tool. Subagents are left out for now: a subagent's row reads its
    /// cost from its transcript, and Codex's transcripts aren't Claude Code's.
    /// </summary>
    public static readonly IReadOnlyList<(string Event, bool Tools)> Codex =
    [
        (SessionStart, false), (UserPromptSubmit, false), (PreToolUse, true), (PostToolUse, true), (PermissionRequest, true),
        (PreCompact, false), (Stop, false), (Interrupt, false), (SessionEnd, false),
    ];

    /// <summary>
    /// The GitHub Copilot events, with whether each is about a tool. Copilot takes Claude Code's names and gives their
    /// payloads Claude Code's fields, all but PermissionRequest's (CopilotEvents reads that one).
    /// </summary>
    public static readonly IReadOnlyList<(string Event, bool Tools)> Copilot =
    [
        (SessionStart, false), (UserPromptSubmit, false), (PreToolUse, true), (PostToolUse, true), (PermissionRequest, true),
        (PreCompact, false), (Stop, false), (SessionEnd, false),
    ];
}

/// <summary>The words of the helper's command line that Claude Code's settings run: termilly-hook hook 1 PreToolUse.</summary>
internal static class HookCommands
{
    public const string Hook = "hook";
    public const string StatusLine = "statusline";
}

/// <summary>Why a session started, as SessionStart says.</summary>
internal static class SessionSources
{
    public const string Startup = "startup";
    public const string Resume = "resume";
    public const string Clear = "clear";
    public const string Compact = "compact";

    /// <summary>
    /// Whether a running agent switched to this session itself (/clear) rather than another agent starting. Not a
    /// resume: `claude --resume` keeps its session id, and one started by what the agent runs mustn't take its place.
    /// </summary>
    public static bool Replaces(string? source) => source is Clear;

    /// <summary>Whether a hook reports a new session's start: it has no conversation to resume until its first turn.</summary>
    public static bool StartsNew(string hookEvent, string? source) => hookEvent == HookEvents.SessionStart && source is (Startup or Clear);

    /// <summary>Whether the session knows nothing yet of what it was told at its start: not one brought back, which has it.</summary>
    public static bool NeedsGuides(string? source) => source is not Resume;
}
