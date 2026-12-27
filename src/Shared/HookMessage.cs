using System.Text.Json;
using System.Text.Json.Nodes;

namespace Termilly.Shared;

/// <summary>
/// The one-line JSON message the helper (Termilly.Agent) sends the app over its pipe for a hook, a status line or an
/// edit (Desktop's AgentHooks reads it), and the API requests that come the same way.
/// </summary>
internal static class HookMessage
{
    /// <summary>Version of the hook command line and message; bump when either changes.</summary>
    public const int Version = 1;

    /// <summary>The longest file path passed on: a cut path would name a different file, so a longer one is dropped.</summary>
    public const int MaxPath = 1000;

    /// <summary>The longest prompt passed on (My prompts shows its start; the terminal has the rest).</summary>
    public const int MaxPrompt = 4000;

    /// <summary>The longest background command passed on (its row shows the start; its output file has the rest).</summary>
    public const int MaxTaskCommand = 300;

    /// <summary>
    /// The longest command passed on while the agent asks to run it (the permission dialog shows it whole): a cut
    /// command would show something else than what runs, so a longer one is dropped and the dialog shows the screen.
    /// </summary>
    public const int MaxAskedCommand = 20000;

    /// <summary>The most folders passed for one shell command.</summary>
    public const int MaxFolders = 10;

    /// <summary>The message's fields.</summary>
    public static class Fields
    {
        public const string Version = "v";
        public const string Pane = "pane";
        public const string Event = "event";
        public const string Session = "session";
        public const string Tool = "tool";
        public const string Message = "message";
        public const string Reason = "reason";
        // Stop: the whole last reply, when the message had to be cut.
        public const string Reply = "reply";
        public const string Target = "target";
        public const string File = "file";
        public const string Cwd = "cwd";
        public const string Dirs = "dirs";
        // SessionStart: the folder the session belongs to, as its shell sees it (also on a server), for resuming it.
        public const string Folder = "folder";
        // SessionStart: why it started (SessionSources), so a session the agent switched to is told from another agent's.
        public const string Source = "source";
        // UserPromptSubmit: what the user sent, for My prompts (kept in Termilly's own encrypted history).
        public const string Prompt = "prompt";
        // Which agent sent it (AgentKinds); a message without one is Claude Code's, as all were before Codex.
        public const string Agent = "agent";

        // A subagent's events, and an Agent call.
        public const string AgentId = "agentId";
        public const string AgentType = "agentType";
        public const string Transcript = "transcript";
        public const string ToolUseId = "toolUseId";
        public const string Description = "description";
        public const string SubagentType = "subagentType";
        public const string Background = "background";
        public const string LaunchedId = "launchedId";

        // A shell command an agent runs in the background (its tool call, then the task id it got).
        public const string ShellTask = "shellTask";
        public const string Command = "command";
        public const string TaskId = "id";

        // A status line's report.
        public const string Limits = "limits";
        public const string FiveHour = "fiveHour";
        public const string SevenDay = "sevenDay";
        public const string Used = "used";
        public const string ResetsAt = "resetsAt";
        public const string Context = "context";
        public const string Size = "size";
        public const string Tokens = "tokens";
        public const string Cost = "cost";
        public const string Usd = "usd";
        public const string DurationMs = "durationMs";
        public const string Model = "model";
        /// <summary>The status line's effort level (EffortLevels).</summary>
        public const string Effort = "effort";

        // A server's Claude account (Account): its organization, how it pays, its plan, and the machine it runs on.
        public const string Account = "account";
        public const string Org = "org";
        public const string Billing = "billing";
        public const string Plan = "plan";
        public const string Machine = "machine";

        // An edit.
        public const string Edit = "edit";
        public const string Edits = "edits";
        public const string Old = "old";
        public const string New = "new";
        public const string ReplaceAll = "replaceAll";
        public const string Content = "content";
        public const string CellId = "cellId";
        public const string NewSource = "newSource";
        public const string EditMode = "editMode";
        public const string Original = "original";
        public const string Truncated = "truncated";
    }
}

/// <summary>The app's one-line answers to a hook message, and what the hook looks for in them.</summary>
internal static class HookReplies
{
    /// <summary>The terminal is one of this window's.</summary>
    public const string Ok = "{\"ok\":true}";
    /// <summary>Not one of this window's terminals (or not a message at all).</summary>
    public const string Unknown = "{\"ok\":false}";
    /// <summary>Known, and please send the edit itself (the change preview's "full edit" mode).</summary>
    public const string SendEdit = "{\"ok\":true,\"send\":\"edit\"}";
    /// <summary>Known, and the terminal allows everything: the hook tells Claude Code to run what it asks for.</summary>
    public const string Allow = "{\"ok\":true,\"allow\":true}";

    public const string OkMark = "\"ok\":true";
    public const string SendEditMark = "\"send\":\"edit\"";
    public const string AllowMark = "\"allow\":true";

    private const string ContextField = "context";

    /// <summary>Known, with a text for the agent to read besides the user's prompt (its guides).</summary>
    public static string WithContext(string text) => new JsonObject { ["ok"] = true, [ContextField] = text }.ToJsonString();

    /// <summary>The text for the agent in a reply; null when it has none.</summary>
    public static string? ContextOf(string? reply)
    {
        try
        {
            return reply is not null && JsonNode.Parse(reply) is JsonObject fields && fields[ContextField] is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }
}

/// <summary>How long each side of the pipe waits.</summary>
internal static class PipeTimeouts
{
    /// <summary>A hook gives up on the app after this: an agent must never wait on Termilly.</summary>
    public static readonly TimeSpan Hook = TimeSpan.FromSeconds(1);
    /// <summary>The page gives an agent's guides within this, so its hook still gets its answer in time.</summary>
    public static readonly TimeSpan HookGuides = TimeSpan.FromMilliseconds(700);
    /// <summary>An agent without hooks asks for its guides once, before it starts: it waits a little longer.</summary>
    public static readonly TimeSpan StartGuides = TimeSpan.FromMilliseconds(1800);
    /// <summary>The page gives those within this.</summary>
    public static readonly TimeSpan PageStartGuides = TimeSpan.FromMilliseconds(1500);
    /// <summary>An edit carries whole files.</summary>
    public static readonly TimeSpan Edit = TimeSpan.FromSeconds(3);
    /// <summary>The app reads a message's line within this.</summary>
    public static readonly TimeSpan Read = TimeSpan.FromSeconds(2);
    /// <summary>An API call; the page may need a moment.</summary>
    public static readonly TimeSpan Api = TimeSpan.FromSeconds(10);
    /// <summary>An API call that may wait on the user (typing into a terminal on production asks first) or on output.</summary>
    public static readonly TimeSpan ApiWaiting = TimeSpan.FromMinutes(2);
    /// <summary>A permission asked for out of sight waits for the user as long as the run may take.</summary>
    public static readonly TimeSpan Asking = TimeSpan.FromHours(1);
    /// <summary>An agent's question in the notification center waits for the user a working day.</summary>
    public static readonly TimeSpan Question = TimeSpan.FromHours(8);
    /// <summary>An agent lets a call to Termilly's MCP server take this long: a question outlasts its own wait a little.</summary>
    public static readonly TimeSpan QuestionTool = Question + TimeSpan.FromSeconds(10);

    /// <summary>How long a call to <paramref name="method"/> may take.</summary>
    public static TimeSpan ForApi(string? method) => method switch
    {
        ApiMethods.Send or ApiMethods.Snippet or ApiMethods.Wait or ApiMethods.Ask or ApiMethods.AgentAsk or ApiMethods.WorkerStart => ApiWaiting,
        ApiMethods.TaskAsk => Asking,
        ApiMethods.Notify => Question,
        _ => Api,
    };
}

/// <summary>What Termilly puts in each terminal's environment for the helper and the claude shim to find it.</summary>
internal static class TerminalEnvironment
{
    /// <summary>The terminal's id in Termilly: which pane an event belongs to.</summary>
    public const string PaneId = "TERMILLY_PANE_ID";
    /// <summary>The named pipe of the Termilly window that owns the terminal.</summary>
    public const string Pipe = "TERMILLY_PIPE";
    /// <summary>Set in an agent team member's terminal: its MCP server offers the team tools (Termilly.Agent/Mcp.cs).</summary>
    public const string TeamMember = "TERMILLY_TEAM";
    /// <summary>Set in a worker's terminal to the terminal that started it: its MCP server offers report_back and ask_parent (Termilly.Agent/Mcp.Workers.cs).</summary>
    public const string Worker = "TERMILLY_WORKER";
    /// <summary>Set in the terminal of an agent that took over another's work: its MCP server offers read_handover (Termilly.Agent/Mcp.HandOver.cs).</summary>
    public const string Handed = "TERMILLY_HANDED";
    /// <summary>The run out of sight an MCP server serves: it offers only ask_permission, for that run (Termilly.Agent/Mcp.cs).</summary>
    public const string Run = "TERMILLY_RUN";
    /// <summary>Claude Code settings file holding Termilly's hooks; the shim passes it with --settings.</summary>
    public const string AgentSettings = "TERMILLY_AGENT_SETTINGS";
    /// <summary>Set by the shim for the Claude Code it starts, so a claude started from inside it isn't hooked twice.</summary>
    public const string AgentShim = "TERMILLY_AGENT_SHIM";
    /// <summary>
    /// The hook helper's path, set by the shim for the Codex it starts: Codex's hooks run it by this variable rather than by
    /// its path, so their text is the same wherever Termilly is installed (Termilly.Agent/Shim.cs).
    /// </summary>
    public const string HookProgram = "TERMILLY_HOOK_EXE";
    /// <summary>The credential ssh's askpass helper reads (SshConnections sets it, Termilly.Agent/Askpass.cs reads it).</summary>
    public const string Credential = "TERMILLY_CREDENTIAL";
}

/// <summary>The files in the data folder's agent folder that the claude shim hands Claude Code.</summary>
internal static class AgentFiles
{
    /// <summary>Termilly's hooks and status line (--settings): its path is in TERMILLY_AGENT_SETTINGS.</summary>
    public const string ClaudeSettings = "claude-settings.json";
    /// <summary>Termilly's MCP server (--mcp-config), next to the settings.</summary>
    public const string ClaudeMcp = "claude-mcp.json";
    /// <summary>GitHub Copilot's plugin of Termilly's hooks (--plugin-dir): a folder next to the settings.</summary>
    public const string CopilotPlugin = "copilot-plugin";
    /// <summary>Termilly's MCP server for GitHub Copilot (--additional-mcp-config), next to the settings.</summary>
    public const string CopilotMcp = "copilot-mcp.json";
    /// <summary>The guides of agents without hooks, a file for each terminal (Termilly.Agent/Agents/GuidesFile.cs): a folder next to the settings.</summary>
    public const string Guides = "guides";
    private const string GuidesExtension = ".md";

    /// <summary>A terminal's file in the guides' folder; null for an id that's no plain file name (a saved window's ids are read from a file).</summary>
    public static string? GuidesFile(string folder, string pane) =>
        pane.Length > 0 && pane.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_') ? Path.Combine(folder, pane + GuidesExtension) : null;
}

/// <summary>
/// The names the agent helper (termilly-hook) is copied under next to the app: it does a different job under each
/// (Termilly.Agent/Program.cs).
/// </summary>
internal static class AgentExecutables
{
    /// <summary>What Claude Code's hooks and status line run.</summary>
    public const string Hook = "termilly-hook";
    /// <summary>The shim terminals find first on PATH: it starts the real Claude Code with Termilly's hooks.</summary>
    public const string Claude = AgentKinds.Claude;
    /// <summary>The same shim for Codex: it starts the real Codex with Termilly's hooks and MCP server.</summary>
    public const string Codex = AgentKinds.Codex;
    /// <summary>The termilly command (the API and MCP server) for scripts and agents.</summary>
    public const string Cli = "termilly";
    /// <summary>ssh's askpass helper: answers a password prompt from the saved credential.</summary>
    public const string Askpass = "termilly-askpass";
}

/// <summary>The names of a Termilly window's pipe (for hooks and the API): its own, or the fixed one.</summary>
/// <summary>The termilly command's MCP server: how it's started, and the tool a run out of sight asks the user through.</summary>
internal static class AgentCommands
{
    public const string Mcp = "mcp";
}

/// <summary>Tools of the termilly MCP server that Termilly itself names (AskingRun.cs).</summary>
internal static class McpTools
{
    /// <summary>Claude Code's --permission-prompt-tool in a run out of sight: the user says Allow or Deny in the task's row.</summary>
    public const string AskPermission = "ask_permission";
}

internal static class PipeNames
{
    /// <summary>A window's pipe is this followed by its process id.</summary>
    public const string Prefix = "termilly-";
    /// <summary>
    /// The pipe a window uses while the background host keeps its shells (Features/BackgroundHost.cs), so their hooks
    /// still find the next window.
    /// </summary>
    public const string Main = "termilly-main";

    public static string ForProcess(int processId) => Prefix + processId;
}
