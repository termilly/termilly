namespace Termilly.Desktop.Services;

/// <summary>Where an agent (Claude Code, Codex) is installed for this user, so code that runs one can be tested without it.</summary>
internal interface IInstalledAgents
{
    /// <summary>The agent's program (AgentKinds), or null when it isn't installed.</summary>
    string? Find(string agent);
}

internal sealed class InstalledAgents : IInstalledAgents
{
    public string? Find(string agent) => SessionProfiles.FindInstalledAgent(agent);
}
