namespace Termilly.Agent;

/// <summary>
/// What a start of an agent can use: the hook settings' path, the helper's own programs, the system, and the agent's real
/// program and the arguments the user gave it (none where a launch is only measured).
/// </summary>
internal sealed record AgentLaunch(string Settings, string HookProgram, string CliProgram, bool Windows)
{
    public string? Agent { get; init; }
    public IReadOnlyList<string>? UserArguments { get; init; }
}

/// <summary>How an agent is started so that it has Termilly's hooks and MCP server, with the user's own config left alone.</summary>
internal interface IAgentStarter
{
    /// <summary>What goes before the user's own arguments.</summary>
    IReadOnlyList<string> Arguments(AgentLaunch launch);

    /// <summary>What's added to its environment (by default, nothing).</summary>
    IReadOnlyDictionary<string, string> Variables(AgentLaunch launch) => new Dictionary<string, string>();
}

/// <summary>An event as Termilly's messages have it: one of HookEvents, its payload with Claude Code's field names.</summary>
internal sealed record AgentHookEvent(string Event, string? Payload);

/// <summary>Reads an agent's own hook events.</summary>
internal interface IAgentEvents
{
    /// <summary>The event in Termilly's terms, or null for one that isn't the terminal's to show.</summary>
    AgentHookEvent? Read(string hookEvent, string? payload);
}

/// <summary>An agent as the helper runs it.</summary>
internal sealed record HelperAgent(AgentDefinition Definition, IAgentStarter Starter, IAgentEvents Events);

/// <summary>An agent started as it is, with nothing of Termilly's: its terminal still shows that it runs.</summary>
internal sealed class PlainStarter : IAgentStarter
{
    public IReadOnlyList<string> Arguments(AgentLaunch launch) => [];
}

/// <summary>An agent without Termilly's hooks has no events to read.</summary>
internal sealed class NoEvents : IAgentEvents
{
    public AgentHookEvent? Read(string hookEvent, string? payload) => null;
}

/// <summary>The agents the helper can be: each also is the name its shim runs under.</summary>
internal static class HelperAgents
{
    public static readonly IReadOnlyList<HelperAgent> All =
    [
        new(AgentDefinitions.Claude, new ClaudeStarter(), new ClaudeEvents()),
        new(AgentDefinitions.Codex, new CodexStarter(new CodexInstall()), new CodexEvents()),
        new(AgentDefinitions.Copilot, new PlainStarter(), new NoEvents()),
        new(AgentDefinitions.OpenCode, OpenCodeStarter.ForThisUser(), new NoEvents()),
    ];

    public static HelperAgent? Find(string? id) => AgentDefinitions.Find(id) is { } known ? All.FirstOrDefault(a => a.Definition == known) : null;
}
