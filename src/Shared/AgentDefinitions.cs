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
    /// <summary>What its item in the new terminal menu types: its program, unless another way of starting it fits better.</summary>
    public string StartCommand { get; init; } = Id;

    /// <summary>
    /// Whether its hooks say which shell commands run in the background. One that doesn't passes on every command, and
    /// what still runs when its turn ends is a background task.
    /// </summary>
    public bool MarksBackgroundCommands { get; init; }

    /// <summary>Whether it says itself that its plan's limit stopped it; else only its figures, used up, show that.</summary>
    public bool SaysLimitReached { get; init; }
}

/// <summary>The agents Termilly knows. A new one is added here, and gets only what is written for it.</summary>
internal static class AgentDefinitions
{
    public static readonly AgentDefinition Claude = new(AgentKinds.Claude, AgentKinds.ClaudeName, "Claude")
    {
        MarksBackgroundCommands = true,
        SaysLimitReached = true,
    };

    public static readonly AgentDefinition Codex = new(AgentKinds.Codex, AgentKinds.CodexName, AgentKinds.CodexName);

    public static readonly AgentDefinition Copilot = new(AgentKinds.Copilot, AgentKinds.CopilotName, "Copilot");

    public static readonly AgentDefinition OpenCode = new(AgentKinds.OpenCode, AgentKinds.OpenCodeName, AgentKinds.OpenCodeName)
    {
        // Its interface that runs in the terminal as Claude Code and Codex do; opencode alone takes the whole screen.
        StartCommand = AgentKinds.OpenCode + " mini",
    };

    /// <summary>Every agent, in the order they're offered.</summary>
    public static readonly IReadOnlyList<AgentDefinition> All = [Claude, Codex, Copilot, OpenCode];

    /// <summary>The agent of an id or a program's name, whatever its case; null for anything else.</summary>
    public static AgentDefinition? Find(string? id) => All.FirstOrDefault(a => a.Id.Equals(id, StringComparison.OrdinalIgnoreCase));

    /// <summary>
    /// The agent a message or a saved file means. With none named it's Claude Code, which was the only one once; a name
    /// this version doesn't know (a newer Termilly's) is null, and never taken for another agent.
    /// </summary>
    public static AgentDefinition? Named(string? id) => string.IsNullOrEmpty(id) ? Claude : All.FirstOrDefault(a => a.Id == id);
}
