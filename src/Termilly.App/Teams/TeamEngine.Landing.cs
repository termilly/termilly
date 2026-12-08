using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Teams;

/// <summary>Landing a task: the merge into the team branch and its check, a landing that got stuck, and what follows one.</summary>
internal sealed partial class TeamEngine
{
    /// <summary>You pressed Land: the task is merged into the team branch and the check runs; it lands, or goes back to its builder.</summary>
    public Task LandAsync(string runId, int number) => LandAsync(runId, number, byItself: false);

    /// <param name="byItself">Auto accept did it, not you: the run's page says so, with Undo.</param>
    private async Task LandAsync(string runId, int number, bool byItself)
    {
        string landing = "", commit = "", check = "", message = "", teamBranch = "";
        var limit = FileLimit.Of(null);
        Change(runId, run =>
        {
            var task = TaskOf(run, number);
            RefuseWhileStuck(run);
            if (BuiltOnMissing(run, task) is { } before)
            {
                throw new TeamRuleException($"#{number} has #{before}'s work in it: accept #{before} first.");
            }
            TaskFlow.Land(task);
            task.AcceptedByItself = byItself;
            Close(run, InboxKinds.Land, number, "Land");
            landing = run.LandingFolder;
            commit = task.Commit!; // what was reviewed, not what the branch has now
            check = run.Check;
            (teamBranch, limit) = (run.TeamBranch, FileLimit.For(run, task.Who));
            message = $"Team {run.Name}: #{task.Number} {task.Title}";
        });
        // One landing at a time in a run: a failed check undoes its own merge, never another's.
        var gate = _landings.GetOrAdd(runId, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync().ConfigureAwait(false);
        try
        {
            if (TurnedBack(runId, number))
            {
                return;
            }
            // Under the gate, so the limit is checked against the very tip it merges into.
            var outcome = RefusedLanding(limit, landing, teamBranch, commit)
                ?? await MergeAsync(landing, commit, message, check).ConfigureAwait(false);
            // Saved before the next landing may start.
            Change(runId, run => AfterLanding(run, TaskOf(run, number), outcome));
        }
        finally
        {
            gate.Release();
        }
    }

    /// <summary>Why a commit isn't merged at all, its file limit looked at first; null: it may be. Nothing is touched yet, so never stuck.</summary>
    private LandOutcome? RefusedLanding(FileLimit limit, string landing, string teamBranch, string commit)
    {
        try
        {
            return OutsideItsFiles(limit, landing, teamBranch, commit) is { } outside
                ? new LandOutcome(false, $"Not merged: {outside}", ForItsMember: true)
                : null;
        }
        catch (Exception e) when (e is IOException or ProcessTimeoutException or ProgramMissingException)
        {
            return new LandOutcome(false, $"Not merged: {e.Message}");
        }
    }

    private async Task<LandOutcome> MergeAsync(string landing, string commit, string message, string check)
    {
        try
        {
            return await git.LandAsync(landing, commit, message, check).ConfigureAwait(false);
        }
        catch (Exception e) when (e is IOException or ProcessTimeoutException or ProgramMissingException or InvalidOperationException)
        {
            return new LandOutcome(false, $"Accepting it failed: {e.Message}", Stuck: true);
        }
    }

    /// <summary>
    /// A landing that waited behind one that got stuck doesn't go on top of it, nor does one Auto accept started that you
    /// turned off meanwhile: it's approved again, true.
    /// </summary>
    private bool TurnedBack(string runId, int number)
    {
        var back = false;
        Change(runId, run =>
        {
            var task = TaskOf(run, number);
            back = IsStuck(run) || (task.AcceptedByItself && !run.AutoAccept);
            if (back)
            {
                TaskFlow.Unland(task);
                task.AcceptedByItself = false;
                if (run.Team.Asks.Land)
                {
                    Approved(run, task); // its Land card back; without one, Go on lands it
                }
            }
        });
        return back;
    }

    /// <summary>Whether a failed landing left the team branch for you to fix.</summary>
    private static bool IsStuck(TeamRun run) => run.Inbox.Any(i => i.Kind == InboxKinds.Stuck && i.Answer is null);

    private static void RefuseWhileStuck(TeamRun run)
    {
        if (IsStuck(run))
        {
            throw new TeamRuleException("The team branch needs fixing first: fix it, then Go on.");
        }
    }

    /// <summary>
    /// Nothing more lands until the team branch is put right: the run pauses, and it's on you. Closed for now
    /// meanwhile, it stays closed and is paused when it's resumed.
    /// </summary>
    private void PauseStuck(TeamRun run, RunTask task, string why)
    {
        if (run.State == RunStates.Closed)
        {
            run.ClosedFrom = RunStates.Paused;
        }
        else
        {
            run.State = RunStates.Paused;
        }
        Ask(run, InboxKinds.Stuck, task.Number, TeamParties.Termilly, $"#{task.Number} wasn't accepted, and the team branch couldn't be put back ({why}). Fix it in {run.LandingFolder}, then Go on.");
    }

    /// <summary>A Reviewer with nothing to review has its terminal closed: it sits in a task's folder, which is about to go.</summary>
    private void CloseDoneReviewers(TeamRun run)
    {
        foreach (var reviewer in run.Members.Where(m => m.Role == TeamRoles.Reviewer && m.Task is null && m.Pane is not null))
        {
            terminals.Close(reviewer.Pane!);
            reviewer.Pane = null;
            reviewer.State = MemberStates.Off;
        }
    }

    /// <summary>
    /// A landed task's folder goes. One that can't be removed (on Windows, while a terminal that sat in it is still
    /// closing) is left behind: the task has landed all the same, and the run goes on.
    /// </summary>
    private void RemoveFolder(TeamRun run, string folder)
    {
        try
        {
            if (!git.IsUntouched(folder))
            {
                // Its commits are on its branch; files nobody committed would go with the folder, so it stays.
                Say(run, TeamParties.Termilly, TeamParties.You, MessageKinds.Note, $"{folder} is kept: it has files that aren't committed. Remove it once you've looked.");
                return;
            }
            git.RemoveWorktree(run.Folder, folder);
        }
        catch (Exception e) when (e is IOException or ProcessTimeoutException or InvalidOperationException)
        {
        }
    }

    private void AfterLanding(TeamRun run, RunTask task, LandOutcome outcome)
    {
        if (outcome.Stuck)
        {
            PauseStuck(run, task, outcome.Why);
        }
        var builder = run.Members.FirstOrDefault(m => m.Task == task.Number && m.Role != TeamRoles.Reviewer);
        if (!outcome.Ok && (builder is null || (task.AcceptedByItself && !outcome.ForItsMember)))
        {
            AskAgain(run, task, outcome);
            return;
        }
        TaskFlow.Landed(task, outcome.Ok, outcome.Why);
        task.Work = null;
        if (!outcome.Ok)
        {
            DidNotGoIn(run, task, builder!, outcome.Why);
            return;
        }
        task.Changes = outcome.Changes;
        (task.Merge, task.NotByItself) = (outcome.Merge, null);
        run.Accepted.Add(task.Number);
        if (run.Check.Length > 0)
        {
            run.CheckedAt = clock.GetUtcNow();
        }
        SayAccepted(run, task, builder?.Id ?? TeamParties.Termilly);
        if (builder is not null)
        {
            Free(builder);
        }
        CloseDoneReviewers(run);
        if (task.Folder is { } folder)
        {
            RemoveFolder(run, folder);
        }
        TaskFlow.ReadyNext(run); // first: its review rows are accepted with it
        if (run.Todo is { } link)
        {
            // All the steps written again, this one ticked: one the To do list missed (not saved yet then) comes back.
            todo.SetSteps(link.Task, run.Tasks);
        }
        StartReady(run);
        AcceptWaiting(run); // one that had this task's work in it can go in now
        if (run.Tasks.All(t => t.State == TeamTaskStates.Landed))
        {
            AllAccepted(run);
        }
    }

    /// <summary>You accepted it and it didn't merge or the check failed, or it's outside its member's files: back to them with why.</summary>
    private void DidNotGoIn(TeamRun run, RunTask task, RunMember builder, string why)
    {
        (task.AcceptedByItself, task.NotByItself) = (false, null);
        Say(run, TeamParties.Termilly, builder.Id, MessageKinds.SendBack, $"#{task.Number}: {why}");
        TaskFlow.Start(task, builder.Id);
        Deliver(run, builder, TeamBriefs.SentBack(task));
    }

    /// <summary>
    /// Auto accept couldn't take it in, or you accepted it and its builder is gone (its accept was undone before): it
    /// waits for you, with why, until you accept it or send it back.
    /// </summary>
    private void AskAgain(TeamRun run, RunTask task, LandOutcome outcome)
    {
        var why = outcome.Why;
        TaskFlow.Unland(task);
        (task.AcceptedByItself, task.NotByItself, task.BrokeCheck) = (false, why, outcome.CheckFailed && PassedBefore(run));
        Say(run, TeamParties.Termilly, TeamParties.You, MessageKinds.SendBack, $"#{task.Number}: {why}");
        AskToAccept(run, task);
    }

    /// <summary>A builder whose task is in: its terminal closes, and it's free for the next one.</summary>
    private void Free(RunMember builder)
    {
        builder.Task = null;
        builder.Launch = null; // a terminal still opening for it isn't wanted any more
        if (builder.Pane is { } pane)
        {
            terminals.Close(pane);
            builder.Pane = null;
        }
        builder.State = MemberStates.Off;
    }

    private void SayAccepted(TeamRun run, RunTask task, string to)
    {
        if (task.AcceptedByItself)
        {
            run.Messages.Add(new TeamMessage(TeamParties.Termilly, to, MessageKinds.Landed, $"#{task.Number} accepted by itself", clock.GetUtcNow(), task.Number));
        }
        else
        {
            Say(run, TeamParties.You, to, MessageKinds.Landed, $"#{task.Number} accepted");
        }
    }

    /// <summary>Every task is accepted: the Orchestrator sums it up, or (with none) the tasks' own reports do.</summary>
    private void AllAccepted(TeamRun run)
    {
        if (Find(run, TeamRoles.Orchestrator) is { } orchestrator)
        {
            Deliver(run, orchestrator, SumUp);
        }
        else
        {
            // No Orchestrator to sum it up (Quick fix): each task's own report says what it did.
            LooksDone(run, new LooksDoneSaid("Every task is accepted.", true, [.. run.Tasks.Select(t => new TaskNote(t.Number, t.Summary ?? ""))], []));
        }
    }
}
