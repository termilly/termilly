using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>
/// How the app reads one agent's sessions on this PC. A part that isn't there is a feature the agent doesn't have: it's
/// left out for it, never read another agent's way.
/// </summary>
internal sealed record AgentSessions(AgentDefinition Agent)
{
    /// <summary>Its sessions as the compact view's lines.</summary>
    public ICompactSource? Compact { get; init; }

    /// <summary>The same for an SSH terminal: its sessions on that server, read over ssh.</summary>
    public Func<SshServer, IProgramStarter, ICompactSource>? CompactOnServer { get; init; }

    /// <summary>How its background commands go.</summary>
    public ITaskOutput? Tasks { get; init; }

    /// <summary>Whether its own reviewer, not the user, answers what a session asks a permission for now.</summary>
    public Func<string, bool>? DecidesItself { get; init; }

    /// <summary>Its sessions' token use.</summary>
    public AgentUsage? Usage { get; init; }
}

/// <summary>An agent's token use: whether the settings show it, and where it's read from.</summary>
/// <param name="Source">Given what hears the account's limits, for an agent whose session files carry them.</param>
/// <param name="ReportLimits">Tells the page those limits; null for an agent whose files have none.</param>
internal sealed record AgentUsage(
    Func<AgentSettings, bool> Shown, Func<Action<PlanLimits>, UsageSource> Source, Action<PageChannel, PlanLimits>? ReportLimits = null);

/// <summary>Every agent's sessions, as the app reads them.</summary>
internal sealed class AgentSessionReaders(IReadOnlyList<AgentSessions> all)
{
    public IReadOnlyList<AgentSessions> All { get; } = all;

    /// <summary>The agent's, by its id (AgentKinds); null for one whose sessions aren't read.</summary>
    public AgentSessions? Of(string agent) => All.FirstOrDefault(a => a.Agent.Id == agent);

    /// <summary>
    /// Hands <paramref name="next"/> each hook event, a permission request marked when the agent's own reviewer answers it.
    /// Should the agent ask the user after all, its prompt is read off the screen (ScreenApprovals).
    /// </summary>
    public Func<AgentEvent, HookReply> MarkSelfReviewed(Func<AgentEvent, HookReply> next) => e => next(e with { SelfReviewed = IsSelfReviewed(e) });

    private bool IsSelfReviewed(AgentEvent e) =>
        e is { Event: HookEvents.PermissionRequest, Session: { Length: > 0 } session } && Of(e.Agent)?.DecidesItself?.Invoke(session) == true;

    /// <summary>The app's own: Claude Code's transcripts and task files, Codex's rollouts, Copilot's events, OpenCode's exports.</summary>
    public static AgentSessionReaders ForThisUser(ClaudeTaskOutput claudeTasks, IProcessRunner runner, IInstalledAgents installed) => new(
    [
        new AgentSessions(AgentDefinitions.Claude)
        {
            Compact = new CompactFileSource(session => UsageTracker.FindTranscript(UsageTracker.ProjectsDirectory(), session), () => new CompactClaude(), key => new ClaudePictures(key)),
            CompactOnServer = (server, programs) => new RemoteClaudeSource(server, programs, () => new CompactClaude(), runner),
            Tasks = claudeTasks,
            Usage = new AgentUsage(s => s.ClaudeUsage, _ => UsageTracker.ClaudeSource(UsageTracker.ProjectsDirectory())),
        },
        new AgentSessions(AgentDefinitions.Codex)
        {
            Compact = new CompactFileSource(session => CodexFiles.FindRollout(CodexFiles.SessionsDirectory(), session), () => new CompactCodex(), key => new CodexPictures(key)),
            Tasks = new CodexTaskOutput(),
            DecidesItself = session => CodexReviewer.Decides(CodexFiles.FindRollout(CodexFiles.SessionsDirectory(), session)),
            Usage = new AgentUsage(s => s.CodexUsage, limits => CodexFiles.Source(CodexFiles.SessionsDirectory(), limits),
                (page, limits) => page.Post(new ToPage.CodexLimitsReport(limits.FiveHour, limits.SevenDay))),
        },
        new AgentSessions(AgentDefinitions.Copilot)
        {
            Compact = new CompactFileSource(session => CopilotFiles.FindEvents(CopilotFiles.SessionsDirectory(), session), () => new CompactCopilot(), key => new CopilotPictures(key)),
            Usage = new AgentUsage(s => s.CopilotUsage, _ => CopilotFiles.Source(CopilotFiles.SessionsDirectory())),
        },
        new AgentSessions(AgentDefinitions.OpenCode)
        {
            Usage = new AgentUsage(s => s.OpenCodeUsage,
                _ => OpenCodeFiles.Source(OpenCodeFiles.DatabasePath(), runner, () => installed.Find(AgentKinds.OpenCode))),
        },
    ]);
}
