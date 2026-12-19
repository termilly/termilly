namespace Termilly.Desktop;

/// <summary>Told what agents do, from their hooks (AgentMonitor): agent teams follow their members this way.</summary>
internal interface IAgentListener
{
    /// <summary>An agent's state changed (AgentStates), with its session when the hook gave one.</summary>
    void Changed(string pane, string state, string? session);

    /// <summary>The agent in a terminal switched to another session itself (/clear).</summary>
    void SessionReplaced(string pane, string session);

    /// <summary>The agent in a terminal was refused by its plan's usage limit, with what it said about it.</summary>
    void LimitReached(string pane, string? session, string? said);

    /// <summary>How much of an agent's plan is used; <paramref name="pane"/> is null when it's the whole account's.</summary>
    void LimitsRead(string? pane, string agent, PlanLimits limits);

    /// <summary>What Claude Code's session in a terminal has cost so far, from its status line.</summary>
    void Spent(string pane, decimal usd, string? session);
}
