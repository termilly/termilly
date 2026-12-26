using System.Text.Json;
using System.Text.Json.Nodes;

namespace Termilly.Desktop.Messaging;

// Coding agents (Claude Code): their state from hooks or `claude agents`, subagents, usage, cost and limits; hooks
// reported from servers; and the page's answers to what the host asks it for the API.

/// <summary>Where an agent state came from: Claude Code's hooks, or polling `claude agents` for unhooked ones.</summary>
internal static class AgentSources
{
    public const string Hooks = "hooks";
    public const string Poll = "poll";
    /// <summary>Set by the page, not an agent: an output alert or a trigger (AgentStates.Attention).</summary>
    public const string Alert = "alert";
    /// <summary>Set by the page: what an agent without hooks tells its terminal itself (js/agentstatus.js).</summary>
    public const string Program = "program";
}

internal static partial class FromPage
{
    /// <summary>Stop a terminal's background task (BackgroundTasks).</summary>
    internal sealed record TaskStop(string Id = "", string? Task = null) : IPageMessage
    {
        public static string Type => "agent:taskStop";
    }

    /// <summary>
    /// The background tasks' output files the page shows live (its task viewer and task windows): these are followed
    /// from now on, and no others (TaskOutputFeed).
    /// </summary>
    internal sealed record TaskOutputWatch(IReadOnlyList<string>? Paths = null) : IPageMessage
    {
        public static string Type => "agent:taskOutputWatch";
    }

    /// <summary>A followed output file's text just before byte <paramref name="Before"/>, for its preview (TaskOutputFeed).</summary>
    internal sealed record TaskOutputEarlier(string? Path = null, long Before = 0) : IPageMessage
    {
        public static string Type => "agent:taskOutputEarlier";
    }

    /// <summary>A followed output file's end again, then each piece added (TaskOutputFeed).</summary>
    internal sealed record TaskOutputLatest(string? Path = null) : IPageMessage
    {
        public static string Type => "agent:taskOutputLatest";
    }

    /// <summary>Claude Code's hook on a server, reported through the terminal (shell/remote/termilly-hook.sh).</summary>
    /// <param name="Payload">The hook's JSON, base64.</param>
    internal sealed record RemoteHook(string Id = "", string? Event = null, string? Payload = null) : IPageMessage
    {
        public static string Type => "remote:hook";
    }

    /// <summary>"Set up Termilly on this host": the page wants the line to type and the installer it reads.</summary>
    internal sealed record RemoteInstall(string Id = "") : IPageMessage
    {
        public static string Type => "remote:install";
    }

    internal sealed record RemoteRemove(string Id = "") : IPageMessage
    {
        public static string Type => "remote:remove";
    }

    /// <summary>The plan limits of an agent (claude, codex) are old: the host asks for them (Features/PlanRefresh.cs).</summary>
    internal sealed record LimitsRefresh(string? Agent = null) : IPageMessage
    {
        public static string Type => "limits:refresh";
    }

    /// <summary>The page wants the models Claude Code offers this account (asked once as it starts).</summary>
    internal sealed record ClaudeModelsAsk : IPageMessage
    {
        public static string Type => "claude:models";
    }

    /// <summary>The status bar's model picker wants the models Codex offers.</summary>
    internal sealed record CodexModelsAsk : IPageMessage
    {
        public static string Type => "codex:models";
    }

    /// <summary>
    /// A model was picked for Codex on this computer in the status bar's picker, with its effort (null: the model's
    /// own): new sessions start with them too, as after a pick in Codex's own /model list.
    /// </summary>
    internal sealed record CodexModelPicked(string Model = "", string? Effort = null) : IPageMessage
    {
        public static string Type => "codex:model-picked";
    }

    /// <summary>
    /// An agent that reports without hooks (OpenCode) changed state in a terminal (AgentStates), in its session when
    /// known: heard as a hook's event is, for a team member's turns and its token use. Replaced: its own /new moved it on
    /// from the session it was in.
    /// </summary>
    internal sealed record AgentReported(string Id, string Agent, string? Session, string State, bool Replaced) : IPageMessage
    {
        public static string Type => "agent:reported";
    }

    /// <summary>
    /// An agent's approval as the page read it off the terminal's screen, for one that asks with no hook
    /// (AgentDefinition.AsksOnScreen). Asking: it waits on the approval, with the command it would run when it shows one;
    /// else the approval it showed has gone, answered, and it works on.
    /// </summary>
    internal sealed record ScreenAsked(string Id = "", string Agent = "", string? Session = null, string? Command = null, bool Asking = false) : IPageMessage
    {
        public static string Type => "agent:screenAsked";
    }

    /// <summary>The status bar's model picker wants the models GitHub Copilot's account may use.</summary>
    internal sealed record CopilotModelsAsk : IPageMessage
    {
        public static string Type => "copilot:models";
    }

    /// <summary>
    /// "Allow everything" turned on or off for a terminal: its agent runs every command without asking (IAllowEverything).
    /// The page sends it again for a terminal it restores with it on.
    /// </summary>
    internal sealed record AllowEverything(string Id = "", bool On = false) : IPageMessage
    {
        public static string Type => "agent:allowEverything";
    }

    /// <summary>The page's answer to what the host asked it (<see cref="ToPage.PageCall"/>): a result, or an error.</summary>
    internal sealed record ApiResult(string? RequestId = null, JsonElement? Result = null, string? Error = null) : IPageMessage
    {
        public static string Type => "api:result";
    }
}

internal static partial class ToPage
{
    /// <summary>A terminal's agent's background tasks, running and just ended (BackgroundTasks).</summary>
    /// <param name="Gone">They went with their agent or shell: none ended as itself (an agent's held "done" isn't due).</param>
    internal sealed record AgentTasks(string Id, IReadOnlyList<TaskView> Tasks, bool Gone = false) : IHostMessage
    {
        public static string Type => "agent:tasks";
    }

    /// <summary>
    /// What a followed task output file says (TaskOutputFeed): its end when it's first followed, was rewritten or was
    /// asked for again (Reset: the page drops what it had), then each piece added to it. At: the byte in the file the
    /// text starts at.
    /// </summary>
    internal sealed record TaskOutput(string Path, string Text, bool Reset, long At) : IHostMessage
    {
        public static string Type => "agent:taskOutput";
    }

    /// <summary>
    /// A followed output file's text before what the page has (TaskOutputEarlier): from byte At, a line's start, up to
    /// byte Before. At 0 is the file's start.
    /// </summary>
    internal sealed record TaskOutputEarlier(string Path, string Text, long At, long Before) : IHostMessage
    {
        public static string Type => "agent:taskOutputEarlier";
    }

    /// <summary>An agent's state from polling `claude agents` (no hooks in that terminal).</summary>
    internal sealed record PolledAgent(string Id, string State, string? Message, string? Session) : IHostMessage
    {
        public static string Type => "agent";

        public string Source { get; } = AgentSources.Poll;
    }

    /// <summary>
    /// An agent's state from one of its hooks; <see cref="Target"/> is the file or command it works on, and
    /// <see cref="Folder"/> (SessionStart) the folder its session belongs to, where it resumes, and <see cref="Prompt"/>
    /// (UserPromptSubmit) what the user sent, for My prompts. <see cref="Agent"/> is which agent it is: claude or codex.
    /// <see cref="Remote"/>: it reported through the terminal (a server, WSL), not on this PC, so it may be signed in to
    /// another account than this PC's Claude Code. <see cref="Command"/>: the shell command it asks the user to allow
    /// (PermissionRequest), exactly, for the permission dialog. <see cref="Reply"/>: the whole last reply (Stop) when
    /// <see cref="Message"/> is cut, for the notification center. <see cref="Fresh"/> (SessionStart): a new session, not
    /// one brought back, so there's no conversation to resume until its first turn.
    /// </summary>
    internal sealed record HookedAgent(
        string Id, string State, string Event, string? Tool, string? Message, string? Reason, string? Session, string? Target,
        string? Folder, string? Prompt = null, string Agent = AgentKinds.Claude, bool Remote = false, string? Command = null, string? Reply = null,
        bool Fresh = false) : IHostMessage
    {
        public static string Type => "agent";

        public string Source { get; } = AgentSources.Hooks;
    }

    /// <summary>
    /// The permission hook allowed what an agent asked, as its terminal allows everything: the tool, and the command or
    /// file (<see cref="What"/>) when the hook says it. The header's list has them (js/allowedlist.js).
    /// </summary>
    internal sealed record AgentAllowed(string Id, string? Tool, string? What) : IHostMessage
    {
        public static string Type => "agent:allowed";
    }

    /// <summary>A subagent's row under its terminal (js/subagents.js): an Agent call, its start and stop, its tools.</summary>
    internal sealed record SubagentRow(
        string Id, string Event, string? AgentId, string? AgentType, string? ToolUseId, string? Description, string? SubagentType,
        bool Background, string? LaunchedId, string? Tool, string? Target, string? Message, string? Session) : IHostMessage
    {
        public static string Type => "subagent";
    }

    /// <summary>A finished subagent's tokens, priced (Pricing.cs).</summary>
    internal sealed record SubagentCost(string Id, string AgentId, double? Usd, string? Model, long Input, long Output) : IHostMessage
    {
        public static string Type => "subagent:cost";
    }

    internal sealed record UsageReport(string Id, ClaudeUsage Usage) : IHostMessage
    {
        public static string Type => "claude:usage";
    }

    /// <summary>
    /// Claude plan limits: a terminal's, from its Claude's status line (<see cref="Id"/>), or, with no id, the ones the
    /// refresh read for the account signed in on this PC. Accounts differ between terminals (another machine, a switch
    /// after one ran out), and the status line doesn't say which, so each terminal shows its own, for as long as
    /// <see cref="Session"/> is the session it runs: the next may be signed in to another account.
    /// </summary>
    internal sealed record LimitsReport(string? Id, string? Session, PlanWindow? FiveHour, PlanWindow? SevenDay) : IHostMessage
    {
        public static string Type => "claude:limits";
    }

    /// <summary>The Codex account's plan limits, from its rollout files: the page shows them on every Codex terminal.</summary>
    internal sealed record CodexLimitsReport(PlanWindow? FiveHour, PlanWindow? SevenDay) : IHostMessage
    {
        public static string Type => "codex:limits";
    }

    /// <summary>The models Codex offers (its /model list), for the status bar's model picker.</summary>
    /// <param name="Default">The model a new session starts with (Codex says which it runs only with its first reply).</param>
    /// <param name="Effort">The reasoning effort config.toml sets for every session; null for each model's own default.</param>
    internal sealed record CodexModelList(IReadOnlyList<CodexModel> Models, string? Default, string? Effort) : IHostMessage
    {
        public static string Type => "codex:models";
    }

    /// <summary>The models Claude Code offers this account, as its /model lists them (ClaudeModels.cs); none before it was ever asked.</summary>
    internal sealed record ClaudeModelList(IReadOnlyList<ClaudeModel> Models) : IHostMessage
    {
        public static string Type => "claude:models";
    }

    /// <summary>The models GitHub Copilot's account may use, as its newest session said (CopilotUsage.cs); none when none has.</summary>
    internal sealed record CopilotModelList(IReadOnlyList<string> Models) : IHostMessage
    {
        public static string Type => "copilot:models";
    }

    /// <summary>
    /// The account signed in to Claude Code on this PC (`claude auth status`): its plan's name, how it signs in, its
    /// organization's id and how it pays (<see cref="ClaudeAccount.Billings"/>). Terminals on this PC run on it.
    /// </summary>
    internal sealed record PlanReport(string? Subscription, string? AuthMethod, string? Org = null, string? Billing = null) : IHostMessage
    {
        public static string Type => "claude:plan";
    }

    /// <summary>
    /// The account a server's or WSL's Claude in a terminal runs on, sent once its session starts: its organization's id,
    /// how it pays, its plan's name, and the machine it runs on (what the terminal shares limits with when the
    /// organization can't be told). Terminals on one organization share its plan limits (js/planchoice.js).
    /// </summary>
    internal sealed record AccountReport(string Id, string? Session, string? Org, string? Billing, string? Plan, string? Machine) : IHostMessage
    {
        public static string Type => "claude:account";
    }

    /// <summary>Claude's own cost for the session (its status line).</summary>
    internal sealed record CostReport(string Id, string? Session, double Usd, double? DurationMs) : IHostMessage
    {
        public static string Type => "claude:cost";
    }

    /// <summary>
    /// Claude Code's own context figures for this terminal's session, and its model; the page prefers them to the
    /// transcript's, and on a server they're all there is.
    /// </summary>
    internal sealed record ContextReport(string Id, string? Session, double Used, long Size, long? Tokens, string? Model = null) : IHostMessage
    {
        public static string Type => "claude:context";
    }

    /// <summary>The effort level Claude Code's status line says this terminal's session runs at (EffortLevels).</summary>
    internal sealed record EffortReport(string Id, string? Session, string Effort) : IHostMessage
    {
        public static string Type => "claude:effort";
    }

    /// <summary>The line to type on a server, and the installer it then reads (js/remotehost.js).</summary>
    internal sealed record RemoteInstall(string Id, string Command, string Payload) : IHostMessage
    {
        public static string Type => "remote:install";
    }

    internal sealed record RemoteInstallFailed(string Id, string Error) : IHostMessage
    {
        public static string Type => "remote:install";
    }

    internal sealed record RemoteRemove(string Id, string Command) : IHostMessage
    {
        public static string Type => "remote:remove";
    }

    /// <summary>
    /// What the host asks the page, answered with api:result: the termilly command's and MCP server's requests
    /// ("api"). <see cref="Fields"/> go into the message as they are, beside its type and request id.
    /// </summary>
    internal sealed record PageCall(string Type, string RequestId, JsonObject Fields)
    {
        private const string RequestIdProperty = "requestId";

        public string Json()
        {
            var message = new JsonObject { [HostMessage.TypeProperty] = Type, [RequestIdProperty] = RequestId };
            foreach (var (name, value) in Fields)
            {
                message[name] = value?.DeepClone();
            }
            return message.ToJsonString();
        }
    }

    /// <summary>The names of what the host asks the page (<see cref="PageCall"/>).</summary>
    internal static class Calls
    {
        public const string Api = "api";
        /// <summary>A paired phone answers an agent, or replies to it (Features/Phone.cs, js/phone.js).</summary>
        public const string PhoneAnswer = "phone:answer";
        /// <summary>A paired phone answers an agent's question in the notification center (Phone/PhoneQuestions.cs, js/phone.js).</summary>
        public const string PhoneQuestion = "phone:question";
        /// <summary>What a terminal shows now, for a phone that starts showing it (Phone/PhoneLive.cs, js/phone.js).</summary>
        public const string PhoneScreen = "phone:screen";
        /// <summary>A paired phone opens, closes, renames or moves a terminal, or adds an SSH host (js/phonemanage.js).</summary>
        public const string PhoneManage = "phone:manage";
        /// <summary>A terminal's Claude Code sessions, for another Termilly computer's Prompt history (Phone/PcPromptsApi.cs, js/myprompts.js).</summary>
        public const string PcSessions = "pc:sessions";

        public static readonly string[] All = [Api, PhoneAnswer, PhoneQuestion, PhoneScreen, PhoneManage, PcSessions];
    }
}
