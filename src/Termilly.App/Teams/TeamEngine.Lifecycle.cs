using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Teams;

/// <summary>A run's life besides its tasks: closing the goal, Close for now and Resume, a restart, Pause, the cost limit.</summary>
internal sealed partial class TeamEngine
{
    /// <summary>You closed the goal: every terminal closes; the team branch and its landing worktree stay for you.</summary>
    public void CloseGoal(string runId) => Change(runId, run =>
    {
        Close(run, InboxKinds.Goal, null, "Closed");
        Finish(run);
    });

    private void Finish(TeamRun run)
    {
        run.State = RunStates.Done;
        CloseTerminals(run);
        foreach (var task in TodoTasksOf(run))
        {
            todo.Done(task);
        }
    }

    /// <summary>You deleted the run: its terminals close and it is forgotten. Its To do tasks stay as they are, free for another run; its branch and worktrees stay for you.</summary>
    public void Delete(string runId)
    {
        lock (_lock)
        {
            var run = runs.Find(runId) ?? throw new TeamRuleException("There's no such run.");
            if (run.Finish is { Ended: false })
            {
                throw new TeamRuleException("The run is finishing: delete it once it's done.");
            }
            Forget(run);
        }
    }

    /// <summary>
    /// Abort, while the plan is made or waits for you (research/mockups/team-plan, 4): the run goes as Delete does, and so
    /// do its landing worktree and team branch, which nothing is built on yet.
    /// </summary>
    public void Abort(string runId)
    {
        lock (_lock)
        {
            var run = runs.Find(runId) ?? throw new TeamRuleException("There's no such run.");
            if ((run.State == RunStates.Closed ? run.ClosedFrom : run.State) is not (RunStates.Planning or RunStates.PlanReady))
            {
                throw new TeamRuleException("Tasks are being built: delete the run instead, which keeps the team branch.");
            }
            StopStartCheck(run);
            // Git first: if it fails, the run is still there to abort again or delete.
            try
            {
                // A worktree someone put files in stays, and so does its branch, checked out there.
                if (run.LandingFolder.Length == 0 || git.IsUntouched(run.LandingFolder))
                {
                    git.RemoveWorktree(run.Folder, run.LandingFolder);
                    git.DropBranchIfEmpty(run.Folder, run.TeamBranch, run.BaseBranch);
                }
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or ProcessTimeoutException or ProgramMissingException)
            {
                RunStartCheck(run);
                throw new TeamRuleException($"Couldn't remove {run.TeamBranch} or its worktree, so the run stays: {e.Message}");
            }
            Forget(run);
        }
    }

    /// <summary>The run is forgotten and its terminals close; one gone before it finished gives its To do tasks back.</summary>
    private void Forget(TeamRun run)
    {
        runs.Remove(run.Id); // first: if it can't be written, nothing has closed
        StopStartCheck(run);
        CloseTerminals(run);
        if (run.State is not (RunStates.Done or RunStates.Finished))
        {
            foreach (var task in TodoTasksOf(run))
            {
                todo.Release(task);
            }
        }
    }

    private void CloseTerminals(TeamRun run)
    {
        foreach (var member in run.Members)
        {
            member.Launch = null; // one still opening is closed when it comes back
            if (member.Pane is null)
            {
                continue;
            }
            terminals.Close(member.Pane);
            member.Pane = null;
            member.State = MemberStates.Off;
        }
    }

    /// <summary>Close for now: the terminals close, their sessions are kept, and Resume opens them again where they were.</summary>
    public void CloseForNow(string runId) => Change(runId, run =>
    {
        if (run.State is RunStates.Done or RunStates.Closed or RunStates.Finished)
        {
            return;
        }
        run.ClosedFrom = run.State;
        run.State = RunStates.Closed;
        Close(run, InboxKinds.Limit, null, "Closed for now");
        CloseTerminals(run);
    });

    /// <summary>Resume after Close for now: members that were on something resume their sessions; the rest wait for work.</summary>
    public void Resume(string runId) => Change(runId, run =>
    {
        if (run.State != RunStates.Closed)
        {
            return;
        }
        run.State = run.ClosedFrom ?? RunStates.Running;
        run.ClosedFrom = null;
        FillWork(run);
        foreach (var member in run.Members.Where(m => m.Task is not null || m.Role == TeamRoles.Orchestrator))
        {
            // What waited for it while the run was closed goes with the prompt it resumes on.
            var waited = run.Pending.Where(p => p.Member == member.Id).Select(p => p.Text).ToList();
            run.Pending.RemoveAll(p => p.Member == member.Id);
            Deliver(run, member, string.Join(' ', ["Termilly: the team is back after a break. Carry on where you were; read_board shows where things are.", .. waited]));
        }
        StartReview(run);
        StartReady(run);
        RunStartCheck(run); // a restart while it was closed cut it off
    });

    /// <summary>
    /// Termilly started again: the members' terminals didn't survive it (they aren't saved). Those that were on
    /// something resume their sessions, or start again on their task; the rest wait until they have work.
    /// </summary>
    public void AfterRestart()
    {
        CloseFinished();
        SumUpOlderRuns();
        foreach (var id in runs.All().Where(r => r.State is not (RunStates.Done or RunStates.Closed or RunStates.Finished)).Select(r => r.Id).ToList())
        {
            Change(id, run =>
            {
                foreach (var member in run.Members)
                {
                    member.Pane = null;
                    member.State = MemberStates.Off;
                }
                var busy = run.Members.Where(m => m.Task is not null || (m.Role == TeamRoles.Orchestrator && run.State is RunStates.Planning or RunStates.Running or RunStates.Paused));
                foreach (var member in busy.ToList())
                {
                    Deliver(run, member, "Termilly restarted. Carry on where you were; read_board shows where things are.");
                }
                // A landing the restart cut off is asked for again, the one merged already first: its merge can only be
                // taken out (its check fails) while nothing is on top of it.
                foreach (var cut in run.Tasks.Where(t => t.State == TeamTaskStates.Landing).OrderByDescending(t => git.HasCommit(run.LandingFolder, run.TeamBranch, t.Commit!)).ToList())
                {
                    TaskFlow.Unland(cut);
                    Approved(run, cut);
                }
                FillWork(run);
                StartReview(run);
                StartReady(run);
                RunStartCheck(run);
            });
        }
    }

    /// <summary>
    /// A run saved by a Termilly from before summaries, its Close the goal waiting, gets its summary from what the
    /// Orchestrator said then and each task's own report, so Show the summary and Finish the run work for it.
    /// </summary>
    private void SumUpOlderRuns()
    {
        foreach (var id in runs.All().Where(r => r.Summary is null && OpenGoal(r) is not null).Select(r => r.Id).ToList())
        {
            Change(id, run => run.Summary = Summary(run, new LooksDoneSaid(OpenGoal(run)!.Text, true,
                [.. run.Tasks.Select(t => new TaskNote(t.Number, t.Summary ?? ""))], [])));
        }
    }

    private static InboxItem? OpenGoal(TeamRun run) => run.Inbox.FirstOrDefault(i => i.Kind == InboxKinds.Goal && i.Answer is null);

    /// <summary>Pause: no new task starts; running ones go on. Again: tasks start as before.</summary>
    public void Pause(string runId, bool paused) => Change(runId, run =>
    {
        if (paused && run.State == RunStates.Running)
        {
            run.State = RunStates.Paused;
        }
        else if (!paused && run.State == RunStates.Paused)
        {
            run.State = RunStates.Running;
            Close(run, InboxKinds.Cost, null, "Resumed");
            // Go on after fixing a stuck team branch: landings can start again.
            var wasStuck = false;
            foreach (var stuck in run.Inbox.Where(i => i.Kind == InboxKinds.Stuck && i.Answer is null))
            {
                stuck.Answer = "Fixed";
                wasStuck = true;
            }
            // What was approved meanwhile with no Land card waiting for you lands now.
            if (wasStuck)
            {
                AcceptWaiting(run);
            }
            StartReady(run);
        }
    });

    /// <summary>The run's Claude Code cost reached the team's limit: it pauses and asks you.</summary>
    private void CheckCost(TeamRun run)
    {
        if (run.Team.CostLimit > 0 && run.Cost >= run.Team.CostLimit && run.State == RunStates.Running)
        {
            run.State = RunStates.Paused;
            Ask(run, InboxKinds.Cost, null, TeamParties.Termilly, $"{run.Name} reached its cost limit (${run.Team.CostLimit:0.##}) and paused.");
        }
    }

    /// <summary>A member quiet for the team's sleep time, with no work, ends its session; it resumes when it has work.</summary>
    private void Sleep(TeamRun run, DateTimeOffset now)
    {
        if (run.Team.SleepAfterMinutes <= 0)
        {
            return;
        }
        var after = TimeSpan.FromMinutes(run.Team.SleepAfterMinutes);
        foreach (var member in run.Members.Where(m => m is { Pane: not null, State: MemberStates.Waiting, QuietSince: { } q } && now - q >= after && m.Session is not null))
        {
            // A review specialist holds its task until its verdict: asleep, nothing would start it again.
            var busy = member is { Specialist: true, Role: TeamRoles.Reviewer, Task: not null }
                || (member.Task is { } n && run.Tasks.FirstOrDefault(t => t.Number == n) is { State: TeamTaskStates.Working or TeamTaskStates.Blocked or TeamTaskStates.SentBack });
            // What waits for an idle specialist is for its next task, in a new terminal.
            if (!busy && (IsIdleSpecialist(member) || run.Pending.All(p => p.Member != member.Id)))
            {
                terminals.Close(member.Pane!);
                member.Pane = null;
                member.State = MemberStates.Off;
            }
        }
    }
}
