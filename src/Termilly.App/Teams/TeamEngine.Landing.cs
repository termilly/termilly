using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Teams;

/// <summary>Landing a task: the merge into the team branch and its check, a landing that got stuck, and what follows one.</summary>
internal sealed partial class TeamEngine
{
    /// <summary>You pressed Land: the task is merged into the team branch and the check runs; it lands, or goes back to its builder.</summary>
    public async Task LandAsync(string runId, int number)
    {
        string landing = "", commit = "", check = "", message = "";
        Change(runId, run =>
        {
            var task = TaskOf(run, number);
            RefuseWhileStuck(run);
            TaskFlow.Land(task);
            Close(run, InboxKinds.Land, number, "Land");
            landing = run.LandingFolder;
            commit = task.Commit!; // what was reviewed, not what the branch has now
            check = run.Check;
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
            LandOutcome outcome;
            try
            {
                outcome = await git.LandAsync(landing, commit, message, check).ConfigureAwait(false);
            }
            catch (Exception e) when (e is IOException or ProcessTimeoutException or ProgramMissingException or InvalidOperationException)
            {
                outcome = new LandOutcome(false, $"Accepting it failed: {e.Message}", Stuck: true);
            }
            // Saved before the next landing may start.
            Change(runId, run => AfterLanding(run, TaskOf(run, number), outcome));
        }
        finally
        {
            gate.Release();
        }
    }

    /// <summary>A landing that waited behind one that got stuck doesn't go on top of it: it's approved again, true.</summary>
    private bool TurnedBack(string runId, int number)
    {
        var stuck = false;
        Change(runId, run =>
        {
            stuck = IsStuck(run);
            if (stuck)
            {
                var task = TaskOf(run, number);
                TaskFlow.Unland(task);
                if (run.Team.Asks.Land)
                {
                    Approved(run, task); // its Land card back; without one, Go on lands it
                }
            }
        });
        return stuck;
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
        TaskFlow.Landed(task, outcome.Ok, outcome.Why);
        if (outcome.Stuck)
        {
            PauseStuck(run, task, outcome.Why);
        }
        var builder = run.Members.FirstOrDefault(m => m.Task == task.Number && m.Role != TeamRoles.Reviewer);
        if (!outcome.Ok)
        {
            Say(run, TeamParties.Termilly, builder?.Id ?? TeamParties.You, MessageKinds.SendBack, $"#{task.Number}: {outcome.Why}");
            if (builder is not null)
            {
                TaskFlow.Start(task, builder.Id);
                Deliver(run, builder, TeamBriefs.SentBack(task));
            }
            return;
        }
        task.Changes = outcome.Changes;
        if (run.Check.Length > 0)
        {
            run.CheckedAt = clock.GetUtcNow();
        }
        Say(run, TeamParties.You, builder?.Id ?? TeamParties.Termilly, MessageKinds.Landed, $"#{task.Number} accepted");
        if (builder is not null)
        {
            builder.Task = null;
            if (builder.Pane is { } pane)
            {
                terminals.Close(pane);
                builder.Pane = null;
            }
            builder.State = MemberStates.Off;
        }
        CloseDoneReviewers(run);
        if (task.Folder is { } folder)
        {
            RemoveFolder(run, folder);
        }
        if (run.Todo is { } link)
        {
            // All the steps written again, this one ticked: one the To do list missed (not saved yet then) comes back.
            todo.SetSteps(link.Task, run.Tasks);
        }
        TaskFlow.ReadyNext(run);
        StartReady(run);
        if (run.Tasks.All(t => t.State == TeamTaskStates.Landed))
        {
            AllAccepted(run);
        }
    }

    /// <summary>Every task is accepted: the Orchestrator sums it up, or (with none) the tasks' own reports do.</summary>
    private void AllAccepted(TeamRun run)
    {
        if (Find(run, TeamRoles.Orchestrator) is { } orchestrator)
        {
            Deliver(run, orchestrator, "Every task is accepted. Check the goal is met, then call looks_done with the summary: a sentence per task, and what you noticed but left out.");
        }
        else
        {
            // No Orchestrator to sum it up (Quick fix): each task's own report says what it did.
            LooksDone(run, new LooksDoneSaid("Every task is accepted.", true, [.. run.Tasks.Select(t => new TaskNote(t.Number, t.Summary ?? ""))], []));
        }
    }
}
