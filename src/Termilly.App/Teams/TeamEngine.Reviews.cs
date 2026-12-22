namespace Termilly.Desktop.Teams;

/// <summary>
/// Reviews of a reported commit: the team's Reviewer first, then every specialist the plan gave a review of that task.
/// Different members review at the same time, each one task at a time.
/// </summary>
internal sealed partial class TeamEngine
{
    /// <summary>The Reviewer's, or a review specialist's, verdict on the commit it was given.</summary>
    public string Review(string pane, string commit, bool approve, string findings) => AsMember(pane, TeamRoles.Reviewer, (run, member) =>
    {
        var task = OwnTask(run, member);
        var rows = TaskFlow.ReviewsOf(run, task).ToList();
        var row = member.Specialist ? rows.First(r => r.Who == member.Name && !TaskFlow.Answered(r, task)) : null;
        // With more than one reviewing it, its builder is told who said so.
        var said = !approve && rows.Count > 0 ? $"{member.Name}: {findings}" : findings;
        TaskFlow.Review(run, task, commit, approve, said, row);
        if (row is null)
        {
            task.Reviewing = false;
        }
        member.Task = null;
        var builder = run.Members.FirstOrDefault(m => m.Task == task.Number && m.Role != TeamRoles.Reviewer);
        Say(run, member.Id, builder?.Id ?? TeamParties.You, approve ? MessageKinds.Review : MessageKinds.SendBack, approve ? $"#{task.Number} approved" : $"#{task.Number}: {findings}");
        if (task.State == TeamTaskStates.Approved)
        {
            StopReviews(run, task); // where one approval is enough, the others need not go on
            Approved(run, task);
        }
        else if (task.State == TeamTaskStates.SentBack)
        {
            StopReviews(run, task);
            if (IsOutOfRounds(run, task))
            {
                WaitForYouAfterRounds(run, task);
            }
            else if (builder is not null)
            {
                TaskFlow.Start(task, builder.Id);
                Deliver(run, builder, TeamBriefs.SentBack(task));
            }
        }
        StartReview(run);
        return "Thanks: your review is in. Your part is over.";
    });

    /// <summary>A commit sent back needs no more looking at: whoever else is on it stops, and gets the next one.</summary>
    private void StopReviews(TeamRun run, RunTask task)
    {
        foreach (var other in run.Members.Where(m => m.Role == TeamRoles.Reviewer && m.Task == task.Number))
        {
            run.Pending.RemoveAll(p => p.Member == other.Id);
            Free(other);
        }
        task.Reviewing = false;
    }

    /// <summary>
    /// Every free reviewer with a commit waiting for it gets a fresh session in that task's folder, read-only. A task
    /// nobody is to review (no Reviewer, no specialist) is approved.
    /// </summary>
    private void StartReview(TeamRun run)
    {
        if (run.State is RunStates.Closed or RunStates.Done or RunStates.Finished)
        {
            return;
        }
        var reviewer = Find(run, TeamRoles.Reviewer);
        foreach (var task in run.Tasks.Where(t => t.State == TeamTaskStates.InReview && t.Role == TeamRoles.Builder).OrderBy(t => t.Number).ToList())
        {
            var skipped = TaskFlow.ReviewedAtEnd(run, task);
            if (reviewer is not null && !skipped && !TaskFlow.Answered(task, task))
            {
                if (reviewer.Task is null && !task.Reviewing)
                {
                    task.Reviewing = true;
                    StartReviewer(run, reviewer, task);
                }
                continue;
            }
            var rows = TaskFlow.ReviewsOf(run, task).ToList();
            if (rows.Count == 0 && (reviewer is null || skipped))
            {
                TaskFlow.Review(run, task, task.Commit!, approve: true, "");
                Approved(run, task);
            }
            foreach (var row in rows.Where(r => !TaskFlow.Answered(r, task)))
            {
                if (run.Members.FirstOrDefault(m => m.Specialist && m.Name == row.Who && m.Task is null) is { } specialist)
                {
                    StartReviewer(run, specialist, task);
                }
            }
        }
    }

    private void StartReviewer(TeamRun run, RunMember reviewer, RunTask task)
    {
        reviewer.Task = task.Number;
        if (reviewer.Pane is { } old)
        {
            terminals.Close(old);
            reviewer.Pane = null;
        }
        reviewer.Session = null;
        reviewer.Cost = 0;
        Say(run, TeamParties.Termilly, reviewer.Id, MessageKinds.Review, $"Review #{task.Number}");
        Launch(run, reviewer, task.Folder ?? run.Folder, TeamBriefs.For(defaults, run, reviewer, task));
    }
}
