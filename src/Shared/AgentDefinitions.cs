using System.Text.Json.Nodes;

namespace Termilly.Shared;

/// <summary>
/// A coding agent Termilly knows: what the app and the helper both need of it. How the helper starts it is in
/// Termilly.Agent/Agents, how the app reads its sessions in Termilly.App's AgentSessions, and what the page shows for it
/// in js/agentkinds.js. An agent without one of those goes without that feature: none falls back to Claude Code's.
/// </summary>
/// <param name="Id">Its id (AgentKinds), which is also its program, its profile and its icon.</param>
/// <param name="Name">The product: Claude Code.</param>
/// <param name="ShortName">What a sentence calls it: Claude.</param>
internal sealed record AgentDefinition(string Id, string Name, string ShortName)
{
    /// <summary>
    /// Whether its hooks say which shell commands run in the background. One that doesn't passes on every command, and
    /// what still runs when its turn ends is a background task.
    /// </summary>
    public bool MarksBackgroundCommands { get; init; }

    /// <summary>Whether it says itself that its plan's limit stopped it; else only its figures, used up, show that.</summary>
    public bool SaysLimitReached { get; init; }

    /// <summary>The tool it asks the user a question with: it needs them then, though no permission is asked.</summary>
    public string QuestionTool { get; init; } = ClaudeTools.AskUserQuestion;

    /// <summary>The tool it puts a plan up for the user's approval with; null for one without.</summary>
    public string? PlanTool { get; init; }

    /// <summary>
    /// Whether a tool's prompt is a choice for the user (a question, a plan), not a permission: allowing everything
    /// never answers it. The page's are NOT_PERMISSIONS (js/allowallbutton.js).
    /// </summary>
    public bool AsksUser(string? tool) => tool is not null && (tool == QuestionTool || tool == PlanTool);

    /// <summary>
    /// What its PermissionRequest hook prints to run the command without asking, in a terminal that allows everything;
    /// null for one whose hooks can't be answered so (Codex's approvals are answered elsewhere).
    /// </summary>
    public string? PermissionAllow { get; init; }

    /// <summary>
    /// Whether it may ask a permission with no PermissionRequest hook (Codex 0.177's code mode asks so for a command its
    /// exec tool runs, Copilot for a path outside its folders), so the page reads the approval off its screen and
    /// reports it (ScreenApprovals).
    /// </summary>
    public bool AsksOnScreen { get; init; }

    /// <summary>
    /// What its hook prints to give it a text to read besides the user's prompt: of the event and the text; null for an
    /// agent without hooks (OpenCode reads a file its config names).
    /// </summary>
    public Func<string, string, string>? Context { get; init; }
}

/// <summary>What a SessionStart or UserPromptSubmit hook prints to add a text to what the agent knows.</summary>
internal static class ContextAnswers
{
    private const string Text = "additionalContext";

    /// <summary>Claude Code's and Codex's: wrapped, with the event's name.</summary>
    public static string Wrapped(string hookEvent, string text) =>
        new JsonObject { ["hookSpecificOutput"] = new JsonObject { ["hookEventName"] = hookEvent, [Text] = text } }.ToJsonString();

    /// <summary>Copilot's: the text alone; it ignores the wrapped one (tried on Copilot 1.0.126).</summary>
    public static string Plain(string hookEvent, string text) => new JsonObject { [Text] = text }.ToJsonString();
}

/// <summary>What a PermissionRequest hook prints to allow the command, in each agent's own words.</summary>
internal static class PermissionAnswers
{
    /// <summary>Claude Code's: code.claude.com/docs/en/hooks, PermissionRequest.</summary>
    public const string ClaudeAllow =
        "{\"hookSpecificOutput\":{\"hookEventName\":\"" + HookEvents.PermissionRequest + "\",\"decision\":{\"behavior\":\"allow\"}}}";

    /// <summary>Copilot's: the behavior alone.</summary>
    public const string CopilotAllow = "{\"behavior\":\"allow\"}";
}

/// <summary>The agents Termilly knows. A new one is added here, and gets only what is written for it.</summary>
internal static class AgentDefinitions
{
    public static readonly AgentDefinition Claude = new(AgentKinds.Claude, AgentKinds.ClaudeName, "Claude")
    {
        MarksBackgroundCommands = true,
        SaysLimitReached = true,
        PlanTool = ClaudeTools.ExitPlanMode,
        PermissionAllow = PermissionAnswers.ClaudeAllow,
        Context = ContextAnswers.Wrapped,
    };

    public static readonly AgentDefinition Codex = new(AgentKinds.Codex, AgentKinds.CodexName, AgentKinds.CodexName)
    {
        AsksOnScreen = true,
        Context = ContextAnswers.Wrapped,
    };

    public static readonly AgentDefinition Copilot = new(AgentKinds.Copilot, AgentKinds.CopilotName, "Copilot")
    {
        QuestionTool = CopilotTools.AskUser,
        PermissionAllow = PermissionAnswers.CopilotAllow,
        // A path outside its folders is asked for in a dialog, with no PermissionRequest (Copilot 1.0.128).
        AsksOnScreen = true,
        Context = ContextAnswers.Plain,
    };

    public static readonly AgentDefinition OpenCode = new(AgentKinds.OpenCode, AgentKinds.OpenCodeName, AgentKinds.OpenCodeName);

    /// <summary>Every agent, in the order they're offered.</summary>
    public static readonly IReadOnlyList<AgentDefinition> All = [Claude, Codex, Copilot, OpenCode];

    /// <summary>Their ids as a sentence names them: claude, codex, copilot or opencode.</summary>
    public static string IdList => $"{string.Join(", ", All.SkipLast(1).Select(a => a.Id))} or {All[^1].Id}";

    /// <summary>The agent of an id or a program's name, whatever its case; null for anything else.</summary>
    public static AgentDefinition? Find(string? id) => All.FirstOrDefault(a => a.Id.Equals(id, StringComparison.OrdinalIgnoreCase));

    /// <summary>
    /// The agent a message or a saved file means. With none named it's Claude Code, which was the only one once; a name
    /// this version doesn't know (a newer Termilly's) is null, and never taken for another agent.
    /// </summary>
    public static AgentDefinition? Named(string? id) => string.IsNullOrEmpty(id) ? Claude : All.FirstOrDefault(a => a.Id == id);
}
