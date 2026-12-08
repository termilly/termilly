using System.Globalization;

namespace Termilly.Desktop.Teams;

/// <summary>
/// A run never waits in silence: a builder whose background command goes on is nudged, then you're asked, and what
/// waits on you is told again while you don't answer.
/// </summary>
internal sealed partial class TeamEngine
{
    /// <summary>How often you're told again of one thing.</summary>
    private const int MaxToldAgain = 3;
    /// <summary>How a question about a long wait reads once the wait is over.</summary>
    private const string WaitOver = "Its command ended";
    /// <summary>How a builder that stopped without a report reads once it has reported.</summary>
    private const string HasReported = "It reported";

    /// <summary>What a builder stands still for until you answer; the rest (a plan, a task to accept) waits at your pace.</summary>
    private static bool HoldsABuilder(InboxItem item) => item.Kind is InboxKinds.Question or InboxKinds.NoReport;

    private void RemindOrchestrator(TeamRun run, DateTimeOffset now)
    {
        if (Find(run, TeamRoles.Orchestrator) is not { Pane: not null, State: not MemberStates.Asking, QuietSince: { } quiet } orchestrator
            || orchestrator.Reminders >= MaxReminders || now - quiet < RemindAfter * (orchestrator.Reminders + 1))
        {
            return;
        }
        var waiting = run.Inbox.Any(i => i.Kind == InboxKinds.Question && !i.ForYou && i.Answer is null) || run.Pending.Any(p => p.Member == orchestrator.Id);
        if (waiting)
        {
            orchestrator.Reminders++;
            TypeTo(orchestrator.Pane, TeamBriefs.Reminder);
        }
    }

    /// <summary>Tells you of something, the first time.</summary>
    private void Tell(TeamRun run, InboxItem item)
    {
        item.ToldAt = clock.GetUtcNow();
        view.NeedsYou(run, item);
    }

    /// <summary>A member's agent reported: whether it waits for your answer, and whether its background command still runs.</summary>
    private void Waits(TeamRun run, RunMember member, string state)
    {
        if (state == AgentStates.NeedsInput)
        {
            member.AskingToldAt ??= clock.GetUtcNow();
        }
        else if (state.Length > 0) // a cost alone says nothing
        {
            member.AskingOver();
        }
        if (member.BackgroundSince is not null && state.Length > 0 && (state == AgentStates.Exited || !background.Runs(member.Pane!, member.Session)))
        {
            EndWait(run, member);
        }
    }

    /// <summary>The wait on a background command is over: what it asked you goes.</summary>
    private static void EndWait(TeamRun run, RunMember member)
    {
        if (member.BackgroundAsked)
        {
            Close(run, InboxKinds.NoReport, member.Task, WaitOver);
        }
        member.BackgroundOver();
    }

    private void LongWaits(TeamRun run, DateTimeOffset now)
    {
        foreach (var item in run.Inbox.Where(i => i is { ForYou: true, Answer: null } && HoldsABuilder(i)))
        {
            if (IsDue(item.ToldAt ?? item.At, item.ToldAgain, now))
            {
                (item.ToldAt, item.ToldAgain) = (now, item.ToldAgain + 1);
                view.NeedsYou(run, item, again: true);
            }
        }
        foreach (var member in run.Members.Where(m => m.Pane is not null))
        {
            if (member is { State: MemberStates.Asking, AskingToldAt: { } told } && IsDue(told, member.AskingToldAgain, now))
            {
                (member.AskingToldAt, member.AskingToldAgain) = (now, member.AskingToldAgain + 1);
                view.StillAsks(member.Pane!); // nothing is typed: that would answer the prompt
            }
            if (run.State == RunStates.Running)
            {
                LongBackground(run, member, now);
            }
        }
    }

    private static bool IsDue(DateTimeOffset told, int again, DateTimeOffset now) => again < MaxToldAgain && now - told >= RemindAfter;

    /// <summary>A background command that goes on and on (it hangs, or waits its turn): its builder looks at it, then you're asked.</summary>
    private void LongBackground(TeamRun run, RunMember member, DateTimeOffset now)
    {
        if (member is not { WaitsOnBackground: true, BackgroundEnded: null, State: MemberStates.Waiting, BackgroundSince: { } since, Task: { } number }
            || member.BackgroundAsked || now - (member.BackgroundNudged ?? since) < RemindAfter)
        {
            return;
        }
        var minutes = ((int)(now - since).TotalMinutes).ToString(CultureInfo.InvariantCulture);
        if (member.BackgroundNudged is null)
        {
            member.BackgroundNudged = now;
            TypeTo(member.Pane!, TeamBriefs.StillRuns(number, minutes));
            return;
        }
        member.BackgroundAsked = true;
        if (run.Inbox.All(i => i.Kind != InboxKinds.NoReport || i.Task != number || i.Answer is not null))
        {
            Ask(run, InboxKinds.NoReport, number, member.Id, $"{member.Name} has waited {minutes} minutes for a background command on #{number}");
        }
    }
}
