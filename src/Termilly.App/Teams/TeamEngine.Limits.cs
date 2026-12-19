using System.Globalization;

namespace Termilly.Desktop.Teams;

/// <summary>
/// Waiting out a usage limit: a member whose agent reached its plan's limit waits, and goes on by itself once the limit
/// is back. The other agent's members keep working.
/// </summary>
internal sealed partial class TeamEngine
{
    /// <summary>A wait longer than this is told you, with a choice; a shorter one only shows on the run.</summary>
    public static readonly TimeSpan LongLimit = TimeSpan.FromHours(6);
    /// <summary>When it isn't known when a limit is back, its members try again after this.</summary>
    public static readonly TimeSpan TryLimitAgain = TimeSpan.FromMinutes(30);
    /// <summary>The agents' clock and ours may differ a little: members go on this long after the reset.</summary>
    public static readonly TimeSpan AfterReset = TimeSpan.FromMinutes(1);
    private const string WaitUntilThen = "Wait until then";
    /// <summary>How the question about a long wait reads once it's over.</summary>
    private const string LimitIsBack = "It's back";
    private const string TimeFormat = "HH:mm";
    private const string DayTimeFormat = "ddd HH:mm";

    /// <summary>Each agent's last figures, as its members report them.</summary>
    private readonly Dictionary<string, PlanLimits> _limits = [];

    /// <summary>A member's agent was refused by its plan's limit: its turn stopped half way.</summary>
    /// <param name="said">What it said about it.</param>
    public void LimitReached(string pane, string? session, string? said) => ForPane(pane, (run, member) =>
    {
        if (session is { Length: > 0 } && member.Session is { } own && own != session)
        {
            return; // an agent the member runs itself
        }
        WaitForLimit(run, member, UsageLimit.Of(_limits.GetValueOrDefault(member.Agent), said, UsageLimit.NearlyFull, clock.GetUtcNow()));
    });

    /// <summary>
    /// An agent's figures. Claude Code says itself when it's refused; Codex only shows it here, as a window used up
    /// while its members work. One that goes on all the same (it has credits) is working again with its next step.
    /// </summary>
    /// <param name="pane">The terminal they came from; null when they are the whole account's.</param>
    public void LimitsRead(string? pane, string agent, PlanLimits limits)
    {
        lock (_lock)
        {
            if (pane is not null && !runs.All().Any(r => r.Members.Any(m => m.Pane == pane)))
            {
                return; // another terminal's agent may be signed in to another account
            }
            _limits[agent] = limits;
            if (UsageLimit.Of(limits, null, SaysLimitReached(agent) ? UsageLimit.NearlyFull : UsageLimit.Full, clock.GetUtcNow()) is not { } usedUp)
            {
                return;
            }
            foreach (var id in runs.All().Where(r => r.Members.Any(m => m.Agent == agent && (StoppedOn(r, m) || m.State == MemberStates.Limited))).Select(r => r.Id).ToList())
            {
                Change(id, run =>
                {
                    foreach (var member in run.Members.Where(m => m.Agent == agent && (m.State == MemberStates.Limited || (!SaysLimitReached(agent) && StoppedOn(run, m)))))
                    {
                        WaitForLimit(run, member, usedUp);
                    }
                });
            }
        }
    }

    /// <summary>Whether a used-up limit stopped a member: it was at work, or its turn ended with its task not reported, its review not given or its plan not made.</summary>
    private static bool StoppedOn(TeamRun run, RunMember member) => member.Pane is not null
        && (member.State is MemberStates.Working
            || (member is { State: MemberStates.Waiting, WaitsOnBackground: false } && OwesWork(run, member)));

    private static bool OwesWork(TeamRun run, RunMember member) => member switch
    {
        { Role: TeamRoles.Orchestrator } => run.State == RunStates.Planning,
        { Role: TeamRoles.Reviewer, Task: { } n } => TaskOf(run, n).State == TeamTaskStates.InReview,
        { Task: { } n } => TaskOf(run, n).State == TeamTaskStates.Working,
        _ => false,
    };

    private void WaitForLimit(TeamRun run, RunMember member, UsedUpWindow? usedUp)
    {
        (member.State, member.QuietSince) = (MemberStates.Limited, null);
        member.StopWaitingOnBackground();
        if (member.Task is { } number && member.Role != TeamRoles.Reviewer)
        {
            TaskOf(run, number).Reminded = false; // it stopped for this, not for want of a report
            Close(run, InboxKinds.NoReport, number, "It waits for its limit");
        }
        var now = clock.GetUtcNow();
        var known = run.Limits.FirstOrDefault(l => l.Agent == member.Agent && l.Until > now);
        if (known is not null && (usedUp is null || known.Window == usedUp.Window || (known.Window != LimitWindows.Unknown && known.Until >= usedUp.Until)))
        {
            return; // another of its members is told already
        }
        EndLimits(run, l => l.Agent == member.Agent);
        var limit = new RunLimit { Agent = member.Agent, Window = usedUp?.Window ?? LimitWindows.Unknown, Until = usedUp?.Until ?? now + TryLimitAgain };
        run.Limits.Add(limit);
        TellOfLimit(run, limit, now);
    }

    private void TellOfLimit(TeamRun run, RunLimit limit, DateTimeOffset now)
    {
        var usedUp = $"{LimitName(limit)} is used up.";
        var sameDay = IsSameDay(limit.Until, now);
        Say(run, TeamParties.Termilly, NoteTo(run), MessageKinds.Note, $"{usedUp} Its members go on {(sameDay ? "at " : "")}{When(limit.Until, sameDay)}.");
        if (limit.Until - now > LongLimit)
        {
            limit.Ask = Ask(run, InboxKinds.Limit, null, TeamParties.Termilly, $"{usedUp} It's back {(sameDay ? "at " : "")}{When(limit.Until, sameDay)}.", [WaitUntilThen], WaitUntilThen).Id;
        }
    }

    /// <summary>Limits that are back: the members that waited for them go on where they were.</summary>
    private void LimitsOver(TeamRun run, DateTimeOffset now)
    {
        foreach (var limit in run.Limits.Where(l => now >= l.Until + AfterReset).ToList())
        {
            EndLimits(run, l => l == limit);
            var waited = run.Members.Where(m => m.Agent == limit.Agent && m.State == MemberStates.Limited).ToList();
            var going = waited.Where(m => m.Task is not null || m.Role == TeamRoles.Orchestrator).ToList();
            if (going.Count > 0)
            {
                var who = string.Join(", ", going.Select(m => m.Task is { } n ? $"{m.Name} goes on with #{n}" : $"{m.Name} goes on"));
                Say(run, TeamParties.Termilly, NoteTo(run), MessageKinds.Note, $"{AgentName(limit.Agent)}'s limit is back. {who}.");
            }
            foreach (var member in waited)
            {
                GoOnAfterLimit(run, member, hasWork: going.Contains(member));
            }
        }
    }

    /// <summary>
    /// Its session is resumed in a new terminal: in the old one the agent may show its own question about the limit,
    /// which a typed line would answer.
    /// </summary>
    private void GoOnAfterLimit(TeamRun run, RunMember member, bool hasWork)
    {
        if (member.Pane is { } pane)
        {
            terminals.Close(pane);
        }
        (member.Pane, member.State) = (null, MemberStates.Off);
        if (!hasWork)
        {
            return;
        }
        var waited = run.Pending.Where(p => p.Member == member.Id).Select(p => p.Text).ToList();
        run.Pending.RemoveAll(p => p.Member == member.Id);
        Deliver(run, member, string.Join(' ', [TeamBriefs.LimitIsBack, .. waited]));
    }

    private static void EndLimits(TeamRun run, Func<RunLimit, bool> which)
    {
        foreach (var limit in run.Limits.Where(which).ToList())
        {
            run.Limits.Remove(limit);
            if (run.Inbox.FirstOrDefault(i => i.Id == limit.Ask && i.Answer is null) is { } ask)
            {
                ask.Answer = LimitIsBack;
            }
        }
    }

    /// <summary>Whom a note in Activity is for that asks you nothing.</summary>
    private static string NoteTo(TeamRun run) => Find(run, TeamRoles.Orchestrator)?.Id ?? TeamParties.Termilly;

    private static string AgentName(string agent) => AgentDefinitions.Find(agent)?.ShortName ?? agent;

    private static bool SaysLimitReached(string agent) => AgentDefinitions.Find(agent)?.SaysLimitReached == true;

    private static string LimitName(RunLimit limit) => limit.Window switch
    {
        LimitWindows.FiveHour => $"{AgentName(limit.Agent)}'s 5-hour limit",
        LimitWindows.Weekly => $"{AgentName(limit.Agent)}'s weekly limit",
        _ => $"{AgentName(limit.Agent)}'s limit",
    };

    private DateTimeOffset Here(DateTimeOffset at) => TimeZoneInfo.ConvertTime(at, clock.LocalTimeZone);

    private bool IsSameDay(DateTimeOffset at, DateTimeOffset now) => Here(at).Date == Here(now).Date;

    /// <summary>"14:20", or "Thu 09:00" on another day.</summary>
    private string When(DateTimeOffset at, bool sameDay) => Here(at).ToString(sameDay ? TimeFormat : DayTimeFormat, CultureInfo.InvariantCulture);
}
