namespace Termilly.Desktop;

/// <summary>Told what agents do, from their hooks (AgentMonitor): agent teams follow their members this way.</summary>
internal interface IAgentListener
{
    /// <summary>An agent's state changed (AgentStates), with its session when the hook gave one.</summary>
    void Changed(string pane, string state, string? session);

    /// <summary>The agent in a terminal switched to another session itself (/clear).</summary>
    void SessionReplaced(string pane, string session);

    /// <summary>What Claude Code's session in a terminal has cost so far, from its status line.</summary>
    void Spent(string pane, decimal usd, string? session);
}
