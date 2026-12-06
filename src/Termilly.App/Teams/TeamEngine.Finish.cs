using System.Globalization;
using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Teams;

/// <summary>What the steps of Finish the run need, read under the lock when it starts.</summary>
internal sealed record FinishPlan(string Repo, string Landing, string Base, string Team, string Name, string Markdown,
    IReadOnlyList<string> Todo, IReadOnlyList<string> Folders, string SaveAs, IReadOnlyList<TaskBranch> Branches, bool Merged);

/// <summary>A task's branch and the worktree it was checked out in.</summary>
internal sealed record TaskBranch(string Branch, string Folder);

/// <summary>What the Orchestrator said in looks_done (or Termilly, for a team without one).</summary>
internal sealed record LooksDoneSaid(string Text, bool Met, IReadOnlyList<TaskNote> Tasks, IReadOnlyList<string> Noticed);

/// <summary>
/// Finish the run (research/mockups/team-finish, A then B): from the summary, what you ticked is done step by step,
/// each shown as it happens; then the run's page says what was done, with Undo the merge, until you close the run.
/// </summary>
internal sealed partial class TeamEngine
{
    /// <summary>One merge into (or undo in) your folder at a time, so each reads its own commits.</summary>
    private readonly object _mergeLock = new();
    /// <summary>Where a saved summary goes in the repository, from its top.</summary>
    internal const string SummaryFolder = "docs/team-runs";
    private const string FileDate = "yyyy-MM-dd";
    private const string MarkdownExtension = ".md";

    /// <summary>Finish the run: its terminals close, then each step you ticked runs in turn; one that fails stops the rest.</summary>
    public Task FinishAsync(string runId, FinishChoice choice) => Task.Run(() =>
    {
        FinishPlan? plan = null;
        List<string> steps = [];
        Change(runId, run =>
        {
            plan = StartFinish(run, choice);
            steps = [.. run.Finish!.Steps.Select(s => s.Kind)];
        });
        RunSteps(runId, plan!, steps);
    });

    /// <summary>The steps in turn until one fails; then the finish has ended.</summary>
    private void RunSteps(string runId, FinishPlan plan, List<string> steps)
    {
        try
        {
            foreach (var kind in steps)
            {
                if (!RunStep(runId, plan, kind))
                {
                    break;
                }
            }
        }
        finally
        {
            // Even when a step threw something unforeseen: the page then shows what was done, and Close the run works.
            Change(runId, run => run.Finish!.Ended = true);
        }
    }

    /// <summary>
    /// Try again, once you fixed what stopped it: a finish whose first step failed goes back to the summary's choices;
    /// one that got past a step runs again from the step that failed, the steps done before it left done.
    /// </summary>
    public Task FinishAgainAsync(string runId) => Task.Run(() =>
    {
        FinishPlan? plan = null;
        List<string> steps = [];
        Change(runId, run =>
        {
            if (run.Finish is not { Ended: true } ended || !ended.Steps.Any(s => s.State == FinishStepStates.Failed))
            {
                throw new TeamRuleException("Only a finish that failed can be tried again.");
            }
            if (ended.Undone)
            {
                throw new TeamRuleException("The merge was undone, so the rest of the finish doesn't run: close the run.");
            }
            if (!ended.Steps.Any(s => s.State == FinishStepStates.Done))
            {
                run.Finish = null;
                run.State = RunStates.Running;
                return;
            }
            plan = PlanOf(run, ended.Choice);
            foreach (var step in ended.Steps.Where(s => s.State is FinishStepStates.Failed or FinishStepStates.Skipped))
            {
                step.State = FinishStepStates.Waiting;
                step.Text = FinishWords.Waiting(step.Kind, plan);
                step.Detail = "";
                steps.Add(step.Kind);
            }
            ended.Ended = false;
        });
        if (plan is not null)
        {
            RunSteps(runId, plan, steps);
        }
    });

    /// <summary>What finishing the run works with: where things are, what it says and which branches and folders are its.</summary>
    private FinishPlan PlanOf(TeamRun run, FinishChoice choice) => new(
        run.Folder, run.LandingFolder, run.BaseBranch, run.TeamBranch, run.Name, SummaryMarkdown.Of(run), [.. TodoTasksOf(run)],
        FoldersOf(run),
        $"{SummaryFolder}/{clock.GetUtcNow().ToString(FileDate, CultureInfo.InvariantCulture)}-{run.TeamBranch[(run.TeamBranch.LastIndexOf('/') + 1)..]}{MarkdownExtension}",
        [.. run.Tasks.Where(t => t.Branch is not null && t.Folder is not null).Select(t => new TaskBranch(t.Branch!, t.Folder!))],
        choice.Changes == FinishChanges.Merge);

    private FinishPlan StartFinish(TeamRun run, FinishChoice choice)
    {
        if (run.Summary is null)
        {
            throw new TeamRuleException("There's no summary yet: every task must be accepted first.");
        }
        if (run.Finish is not null)
        {
            throw new TeamRuleException("The run is finished already.");
        }
        if (!FinishChanges.All.Contains(choice.Changes))
        {
            throw new TeamRuleException("Pick where the changes go.");
        }
        CheckResolved(run, choice);
        run.State = RunStates.Finished;
        CloseTerminals(run);
        Close(run, InboxKinds.Goal, null, "Finished");
        var plan = PlanOf(run, choice);
        IEnumerable<string> kinds =
        [
            .. choice.SaveSummary ? [FinishStepKinds.Save] : Array.Empty<string>(),
            choice.Changes,
            .. choice.TickTodo && plan.Todo.Count > 0 ? [FinishStepKinds.Todo] : Array.Empty<string>(),
            .. choice.RemoveWorktrees ? [FinishStepKinds.Worktrees] : Array.Empty<string>(),
            // A branch checked out in a worktree can't go: only after the worktrees do.
            .. choice.RemoveWorktrees && choice.DeleteBranches ? [FinishStepKinds.Branches] : Array.Empty<string>(),
        ];
        run.Finish = new RunFinish { Choice = choice, Steps = [.. kinds.Select(k => new FinishStep { Kind = k, Text = FinishWords.Waiting(k, plan) })] };
        return plan;
    }

    /// <summary>One step: shown as doing, done, then shown done or failed (the steps after it skipped). False when it failed.</summary>
    private bool RunStep(string runId, FinishPlan plan, string kind)
    {
        Change(runId, run => Step(run, kind).State = FinishStepStates.Doing);
        try
        {
            var detail = Do(runId, plan, kind);
            Change(runId, run =>
            {
                var step = Step(run, kind);
                step.State = FinishStepStates.Done;
                step.Text = FinishWords.Did(kind, plan, run.Finish!);
                step.Detail = detail;
            });
            return true;
        }
        catch (Exception e) when (e is TeamRuleException or IOException or UnauthorizedAccessException or ProcessTimeoutException or ProgramMissingException or InvalidOperationException or ArgumentException)
        {
            Change(runId, run =>
            {
                var step = Step(run, kind);
                step.State = FinishStepStates.Failed;
                step.Detail = e.Message;
                foreach (var later in run.Finish!.Steps.Where(s => s.State == FinishStepStates.Waiting))
                {
                    later.State = FinishStepStates.Skipped;
                }
            });
            return false;
        }
    }

    private static FinishStep Step(TeamRun run, string kind) => run.Finish!.Steps.First(s => s.Kind == kind);

    /// <summary>Does a step; returns the line shown under it.</summary>
    private string Do(string runId, FinishPlan plan, string kind)
    {
        switch (kind)
        {
            case FinishStepKinds.Save:
                var saved = finish.SaveFile(plan.Landing, plan.SaveAs, plan.Markdown, $"Team {plan.Name}: summary");
                Change(runId, run => run.Finish!.SavedAs = saved);
                return saved;
            case FinishStepKinds.Merge:
                MergeResult merged;
                lock (_mergeLock)
                {
                    merged = finish.Merge(plan.Repo, plan.Base, plan.Team, $"Merge {plan.Team}: {plan.Name}");
                }
                Change(runId, run => (run.Finish!.MergedFrom, run.Finish.MergeCommit) = (merged.Before, merged.Commit));
                return "Nothing is pushed.";
            case FinishStepKinds.PullRequest:
                var made = finish.PullRequest(plan.Landing, plan.Base, plan.Name, plan.Markdown);
                Change(runId, run => (run.Finish!.PullRequest, run.Finish.PullRequestUrl) = (made.Number, made.Url));
                return $"Pushed {plan.Team}";
            case FinishStepKinds.Todo:
                foreach (var task in plan.Todo)
                {
                    todo.Done(task);
                }
                return "";
            case FinishStepKinds.Worktrees:
                return RemoveWorktrees(plan);
            case FinishStepKinds.Branches:
                return DeleteBranches(runId, plan);
            default:
                return "Merge it later yourself";
        }
    }

    /// <summary>The run's worktrees: its landing one and its tasks'.</summary>
    private static IReadOnlyList<string> FoldersOf(TeamRun run) => [run.LandingFolder, .. run.Tasks.Select(t => t.Folder).OfType<string>()];

    /// <summary>The run's worktrees go, but one with changes that aren't committed stays (removing it would lose them).</summary>
    private string RemoveWorktrees(FinishPlan plan)
    {
        var kept = RemoveUnchanged(plan.Repo, plan.Folders);
        return kept.Count == 0
            ? $"The branch {plan.Team} is kept"
            : $"The branch {plan.Team} is kept, and {string.Join(", ", kept)}: it has changes that aren't committed";
    }

    /// <summary>
    /// The run's branches go once their work is merged: each task's into the team branch, and the team branch into yours
    /// when the changes were merged. One whose worktree was kept (changes in it), or with work merged nowhere, stays.
    /// </summary>
    private string DeleteBranches(string runId, FinishPlan plan)
    {
        var keptFolders = plan.Folders.Where(finish.HasChanges).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var kept = plan.Branches.Where(b => keptFolders.Contains(b.Folder) || git.DeleteMergedBranch(plan.Repo, b.Branch, plan.Team) is null)
            .Select(b => b.Branch).ToList();
        if (!plan.Merged)
        {
            return string.Join(" ", [$"{plan.Team} is kept: its changes aren't merged into {plan.Base}.", .. KeptLine(kept)]);
        }
        if (!keptFolders.Contains(plan.Landing) && git.DeleteMergedBranch(plan.Repo, plan.Team, plan.Base) is { } tip)
        {
            Change(runId, run => run.Finish!.DeletedTeamTip = tip);
        }
        else
        {
            kept.Insert(0, plan.Team);
        }
        return string.Join(" ", KeptLine(kept));
    }

    /// <summary>The branches that stayed, as a line under the step; none when every one went.</summary>
    private static IEnumerable<string> KeptLine(List<string> kept) =>
        kept.Count == 0 ? [] : [$"Kept {string.Join(", ", kept)}: work on it isn't merged, or its worktree has changes."];

    /// <summary>Undo the merge: your branch goes back to before it, while it's still at the merge and not pushed.</summary>
    public void UndoMerge(string runId) => Change(runId, run =>
    {
        if (run.Finish is not { MergeCommit: { } commit, MergedFrom: { } before, Undone: false } done)
        {
            throw new TeamRuleException("There's no merge to undo.");
        }
        // The deleted team branch first, where it was: if it can't be made, your branch isn't touched either.
        var tip = done.DeletedTeamTip;
        if (tip is not null)
        {
            git.MakeBranch(run.Folder, run.TeamBranch, tip);
        }
        try
        {
            lock (_mergeLock)
            {
                finish.UndoMerge(run.Folder, new MergeResult(run.BaseBranch, before, commit));
            }
        }
        catch (Exception) when (tip is not null)
        {
            // Still merged: it goes again, so Undo can be tried again as it was.
            git.DeleteMergedBranch(run.Folder, run.TeamBranch, run.BaseBranch);
            throw;
        }
        done.DeletedTeamTip = null;
        done.Undone = true;
        var step = Step(run, FinishStepKinds.Merge);
        step.Text = $"Undid the merge into {run.BaseBranch}";
        step.Detail = $"{run.BaseBranch} is back as it was; the changes are still on {run.TeamBranch}";
    });

    /// <summary>Removes the worktrees with nothing uncommitted in them; returns the ones kept.</summary>
    private List<string> RemoveUnchanged(string repo, IReadOnlyList<string> folders)
    {
        var kept = folders.Where(finish.HasChanges).ToList();
        foreach (var folder in folders.Except(kept))
        {
            git.RemoveWorktree(repo, folder);
        }
        return kept;
    }

    /// <summary>
    /// Close the run: its page and row go; its summary stays with it, read-only. Worktrees the finish removed are tried
    /// again: on Windows a folder a member's closing terminal was still in is left behind, empty.
    /// </summary>
    public void CloseRun(string runId) => Change(runId, run =>
    {
        if (run.State != RunStates.Finished || run.Finish is not { Ended: true } finished)
        {
            throw new TeamRuleException("Finish the run first.");
        }
        finished.LeftoversGone = !RemoveLeftovers(run);
        run.State = RunStates.Done;
    });

    /// <summary>
    /// Folders the finish's worktree removal left behind empty go; a worktree it kept (changes in it) is never touched, and
    /// a folder still in use stays, the run closing all the same. True when one is still there, to try again later.
    /// </summary>
    private bool RemoveLeftovers(TeamRun run)
    {
        // Failed part way, the folders it did remove may have been left behind too.
        if (run.Finish?.Steps.Any(s => s.Kind == FinishStepKinds.Worktrees && s.State is FinishStepStates.Done or FinishStepStates.Failed) != true)
        {
            return false;
        }
        var stays = false;
        foreach (var folder in FoldersOf(run))
        {
            try
            {
                stays |= git.RemoveLeftover(folder);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                stays = true; // still in use: empty, it holds nothing to lose
            }
        }
        return stays;
    }

    /// <summary>
    /// Tick: a folder left behind when the worktrees went (a member's terminal still closing in it) goes once it's free,
    /// whether or not the run was closed; a run whose folders have all gone isn't tried again.
    /// </summary>
    private void SweepLeftovers()
    {
        foreach (var run in runs.All().Where(r => r.Finish is { Ended: true, LeftoversGone: false }).ToList())
        {
            if (!RemoveLeftovers(run))
            {
                Change(run.Id, r => r.Finish!.LeftoversGone = true);
            }
        }
    }

    /// <summary>
    /// After a restart a finished run left open is closed, as Close the run would. One where a step failed stays for you
    /// to see, and so does one the restart cut off while it finished, its unfinished steps marked.
    /// </summary>
    private void CloseFinished()
    {
        foreach (var id in runs.All().Where(r => r.State == RunStates.Finished).Select(r => r.Id).ToList())
        {
            Change(id, run =>
            {
                if (run.Finish is not { Ended: false } cut)
                {
                    if (run.Finish?.Steps.Any(s => s.State == FinishStepStates.Failed) != true)
                    {
                        var stays = RemoveLeftovers(run);
                        if (run.Finish is { } ended)
                        {
                            ended.LeftoversGone = !stays;
                        }
                        run.State = RunStates.Done;
                    }
                    return;
                }
                foreach (var step in cut.Steps.Where(s => s.State is FinishStepStates.Doing or FinishStepStates.Waiting))
                {
                    step.Detail = step.State == FinishStepStates.Doing ? "Termilly closed while this ran: check it by hand." : "";
                    step.State = step.State == FinishStepStates.Doing ? FinishStepStates.Failed : FinishStepStates.Skipped;
                }
                cut.Ended = true;
            });
        }
    }

    /// <summary>Something read for the summary that may not be there (git gone, a branch missing): null then.</summary>
    private static T? Try<T>(Func<T> read) where T : class
    {
        try
        {
            return read();
        }
        catch (Exception e) when (e is IOException or ProcessTimeoutException or ProgramMissingException or InvalidOperationException or TeamRuleException)
        {
            return null;
        }
    }
}

/// <summary>How each step of Finish the run reads, before and once done.</summary>
internal static class FinishWords
{
    public static string Waiting(string kind, FinishPlan plan) => kind switch
    {
        FinishStepKinds.Save => "Save the summary in the repository",
        FinishStepKinds.Merge => $"Merge into {plan.Base}",
        FinishStepKinds.PullRequest => $"Open a pull request into {plan.Base}",
        FinishStepKinds.Keep => $"Keep {plan.Team}",
        FinishStepKinds.Todo => "Mark the To do tasks done",
        FinishStepKinds.Branches => "Delete the run's branches",
        _ => "Remove the run's worktrees",
    };

    public static string Did(string kind, FinishPlan plan, RunFinish finish) => kind switch
    {
        FinishStepKinds.Save => "Saved the summary in the repository",
        FinishStepKinds.Merge => $"Merged into {plan.Base}",
        FinishStepKinds.PullRequest => $"Opened pull request #{finish.PullRequest}",
        FinishStepKinds.Keep => $"Kept {plan.Team}",
        FinishStepKinds.Todo => plan.Todo.Count == 1 ? "Marked the To do task done" : $"Marked {plan.Todo.Count} To do tasks done",
        FinishStepKinds.Branches => finish.DeletedTeamTip is not null ? "Deleted the run's branches" : "Deleted the members' branches",
        _ => "Removed the run's worktrees",
    };
}
