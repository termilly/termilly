namespace Termilly.Desktop.Teams;

/// <summary>
/// Ready to accept (research/mockups/team-pages, part 3): an approved task asks you, with what it changed; Auto accept
/// takes each one in by itself, and Undo takes the last one back out.
/// </summary>
internal sealed partial class TeamEngine
{
    /// <summary>What the Orchestrator hears when there's nothing left to accept.</summary>
    private const string SumUp = "Every task is accepted. Check the goal is met, then call looks_done with the summary: a sentence per task, and what you noticed but left out.";

    /// <summary>Approved: accepting it waits for you, or happens now when the team doesn't ask or the run's Auto accept is on.</summary>
    private void Approved(TeamRun run, RunTask task)
    {
        if (run.Team.Asks.Land && !ByItself(run, task))
        {
            AskToAccept(run, task);
        }
        else if (!IsStuck(run))
        {
            _ = LandAsync(run.Id, task.Number, ByItself(run, task));
        }
    }

    /// <summary>The task is on you, with what its branch changed (left out when git can't say: you're asked all the same).</summary>
    private void AskToAccept(TeamRun run, RunTask task)
    {
        task.Work = Try(() => git.WorkOf(run.LandingFolder, run.TeamBranch, task.Commit!));
        var text = task.NotByItself is { } why
            ? $"#{task.Number} {task.Title} didn't go into the team branch: {why}"
            : $"#{task.Number} {task.Title} is approved. Accept it into the team branch?";
        Ask(run, InboxKinds.Land, task.Number, Find(run, TeamRoles.Reviewer)?.Id ?? TeamParties.Termilly, text);
    }

    /// <summary>Whether Auto accept takes the task in: not mock-ups (you pick one), nor a task it tried that didn't go in.</summary>
    private static bool ByItself(TeamRun run, RunTask task) =>
        run.Team.Asks.Land && run.AutoAccept && task.Role != TeamRoles.Designer && task.NotByItself is null;

    private static bool WaitsForYou(TeamRun run, RunTask task) => run.Inbox.Any(i => i.Kind == InboxKinds.Land && i.Task == task.Number && i.Answer is null);

    /// <summary>The first task whose work is in this one's branch but not in the team branch (its accept was undone).</summary>
    private int? BuiltOnMissing(TeamRun run, RunTask task) =>
        run.Tasks.FirstOrDefault(t => t != task && t.State != TeamTaskStates.Landed && t.UndoneMerges.Any(m => git.HasCommit(run.LandingFolder, task.Commit!, m)))?.Number;

    /// <summary>What waits for you since before Termilly kept what a task changed gets it now.</summary>
    private void FillWork(TeamRun run)
    {
        foreach (var task in run.Tasks.Where(t => t is { State: TeamTaskStates.Approved, Work: null } && WaitsForYou(run, t)))
        {
            task.Work = Try(() => git.WorkOf(run.LandingFolder, run.TeamBranch, task.Commit!));
        }
    }

    /// <summary>Takes in the approved tasks that don't wait for you: those Auto accept may, and those with no card of yours.</summary>
    private void AcceptWaiting(TeamRun run)
    {
        if (IsStuck(run))
        {
            return;
        }
        foreach (var task in run.Tasks.Where(t => t.State == TeamTaskStates.Approved && BuiltOnMissing(run, t) is null && (ByItself(run, t) || !WaitsForYou(run, t))).ToList())
        {
            _ = LandAsync(run.Id, task.Number, ByItself(run, task));
        }
    }

    /// <summary>Auto accept for this run. On, what waits for you now goes in too; off, what was about to waits for you.</summary>
    public void SetAutoAccept(string runId, bool on) => Change(runId, run =>
    {
        if (!run.Team.Asks.Land)
        {
            throw new TeamRuleException("This team accepts each task by itself already.");
        }
        if (run.State is not (RunStates.Running or RunStates.Paused))
        {
            throw new TeamRuleException("No tasks are being built now.");
        }
        if (on)
        {
            TurnOnAutoAccept(run);
        }
        else
        {
            TurnOffAutoAccept(run);
        }
    });

    /// <summary>
    /// Allow everything for this run: members started from now on run every command without asking (the Reviewer
    /// stays read-only). Turning it on says how many members' commands waited; the plan, questions and accepting don't change.
    /// </summary>
    public void SetAllowEverything(string runId, bool on) => Change(runId, run =>
    {
        if (run.State is RunStates.Finished or RunStates.Done)
        {
            throw new TeamRuleException("The run is over.");
        }
        if (on && !run.AllowEverything)
        {
            var waiting = run.Members.Count(m => m is { State: MemberStates.Asking } && m.Role != TeamRoles.Reviewer);
            Say(run, TeamParties.You, TeamParties.Termilly, MessageKinds.Note, AllowEverythingOn(waiting));
        }
        run.AllowEverything = on;
    });

    internal static string AllowEverythingOn(int waiting) => $"Allow everything is on: {waiting} waiting commands allowed. Members no longer ask.";

    private void TurnOnAutoAccept(TeamRun run)
    {
        run.AutoAccept = true;
        foreach (var task in run.Tasks.Where(t => t.State == TeamTaskStates.Approved))
        {
            task.NotByItself = null; // you turned it on with this one in front of you
        }
        AcceptWaiting(run);
    }

    private void TurnOffAutoAccept(TeamRun run)
    {
        var held = run.Tasks.Where(t => t.State == TeamTaskStates.Approved && ByItself(run, t) && !WaitsForYou(run, t)).ToList();
        run.AutoAccept = false;
        foreach (var task in held)
        {
            AskToAccept(run, task);
        }
    }

    /// <summary>You sent an approved task back with what should change: its builder goes on with it, as after a review.</summary>
    public void SendBack(string runId, int number, string what) => Change(runId, run =>
    {
        var task = TaskOf(run, number);
        TaskFlow.CanSendBack(task, what);
        var builder = run.Members.FirstOrDefault(m => m.Task == number && m.Role != TeamRoles.Reviewer);
        if (builder is null)
        {
            // Its accept was undone, so its builder and folder are gone. Git first: if it fails, the task still waits for you.
            task.Folder = git.ReopenTaskWorktree(run.Folder, task.Branch!);
        }
        // Its builder hears why it didn't go in too; what it reports next is new work, which Auto accept may take in.
        TaskFlow.SendBack(task, task.NotByItself is { } why ? $"{what.Trim()} (It didn't go into the team branch: {why})" : what);
        (task.Work, task.NotByItself) = (null, null);
        Close(run, InboxKinds.Land, number, $"Sent back: {task.Findings}");
        Say(run, TeamParties.You, builder?.Id ?? TeamParties.Termilly, MessageKinds.SendBack, $"#{number}: {task.Findings}");
        if (builder is not null)
        {
            TaskFlow.Start(task, builder.Id);
            task.Reminded = false;
            Deliver(run, builder, TeamBriefs.SentBack(task));
            return;
        }
        TaskFlow.Release(task); // the next free builder takes it, on its own branch
        StartReady(run);
    });

    /// <summary>
    /// Undo on a task Auto accept took in: its merge goes back out while it's the last thing on the team branch, and the
    /// task waits for you again, with Auto accept off.
    /// </summary>
    public void UndoAccept(string runId, int number) => Change(runId, run =>
    {
        var task = TaskOf(run, number);
        if (run.State is not (RunStates.Running or RunStates.Paused) || run.Resolve is not null || task is not { State: TeamTaskStates.Landed, AcceptedByItself: true, Merge: not null })
        {
            throw new TeamRuleException($"There's no accept of #{number} to undo.");
        }
        RefuseWhileStuck(run);
        if (run.Accepted.LastOrDefault() != number || run.Tasks.Any(t => t.State == TeamTaskStates.Landing))
        {
            throw new TeamRuleException($"Another task was accepted after #{number}, so it can't be undone.");
        }
        finish.UndoMergeCommit(run.LandingFolder, task.Merge.Before, task.Merge.Commit);
        TakenBackOut(run, task);
    });

    private void TakenBackOut(TeamRun run, RunTask task)
    {
        var wasAll = run.Tasks.All(t => t.State == TeamTaskStates.Landed);
        TurnOffAutoAccept(run); // first: this task gets its own card below
        TaskFlow.Unaccept(run, task);
        run.Accepted.Remove(task.Number);
        task.UndoneMerges.Add(task.Merge!.Commit);
        (task.AcceptedByItself, task.Merge, task.Changes) = (false, null, null);
        Say(run, TeamParties.You, TeamParties.Termilly, MessageKinds.Note, $"#{task.Number} taken back out of the team branch");
        AskToAccept(run, task);
        if (run.Todo is { } link)
        {
            todo.SetSteps(link.Task, run.Tasks);
        }
        if (wasAll)
        {
            NotDoneAfterAll(run, task);
        }
    }

    /// <summary>The run was being summed up: that waits until every task is accepted again.</summary>
    private void NotDoneAfterAll(TeamRun run, RunTask task)
    {
        run.Summary = null;
        Close(run, InboxKinds.Goal, null, "Undone");
        if (Find(run, TeamRoles.Orchestrator) is { } orchestrator && run.Pending.RemoveAll(p => p.Member == orchestrator.Id && p.Text == SumUp) == 0)
        {
            Deliver(run, orchestrator, $"The user took #{task.Number} back out of the team branch. Wait: Termilly tells you when every task is accepted again.");
        }
    }
}
