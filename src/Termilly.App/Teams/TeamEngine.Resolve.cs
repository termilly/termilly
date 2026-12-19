namespace Termilly.Desktop.Teams;

/// <summary>
/// Resolve conflicts (#113, research/mockups/merge-conflicts): when the team branch conflicts with yours, your branch
/// is merged into it in the team's folder, the Git window settles the conflicts and commits the merge, and the check
/// runs on it. A failed check keeps Merge into your branch off until the merge commit is undone.
/// </summary>
internal sealed partial class TeamEngine
{
    /// <summary>Resolve conflicts: your branch merged into the team branch, stopped on its conflicts for the Git window.</summary>
    public void ResolveConflicts(string runId)
    {
        var clean = false;
        Change(runId, run =>
        {
            if (run.Finish is not null)
            {
                throw new TeamRuleException("The run is finished already.");
            }
            if (run.Summary?.Merge is not { Ok: false, Files.Count: > 0 } || run.Resolve is { Commit: not null })
            {
                throw new TeamRuleException("There are no conflicts with your branch to resolve.");
            }
            var started = finish.StartMerge(run.LandingFolder, run.BaseBranch, run.TeamBranch, $"Merge {run.BaseBranch} into {run.TeamBranch}");
            run.Resolve = new RunResolve { Before = started.Before };
            clean = !started.Conflicts;
        });
        if (clean)
        {
            // It merged after all (your branch moved meanwhile): nothing to settle, so it's checked straight away.
            _ = MergeCommittedAsync(runId).ContinueWith(_ => { }, TaskScheduler.Default);
        }
    }

    /// <summary>The merge was committed in the Git window: the check runs on it, and the summary says what it found.</summary>
    public async Task MergeCommittedAsync(string runId)
    {
        string folder = "", check = "";
        Change(runId, run =>
        {
            if (run.Finish is not null || run.Resolve is not { Checking: false } resolve)
            {
                throw new TeamRuleException("There's no merge of your branch to check.");
            }
            resolve.Commit = finish.MergeCommitted(run.LandingFolder, resolve.Before, run.BaseBranch)
                ?? throw new TeamRuleException("The merge isn't committed yet: settle its conflicts and commit it in the Git window.");
            (resolve.Checking, resolve.CheckFailed) = (true, null);
            (folder, check) = (run.LandingFolder, run.Check);
        });
        var failed = check.Length == 0 ? null : await git.CheckAsync(folder, check).ConfigureAwait(false);
        Change(runId, run =>
        {
            if (run.Resolve is not { } resolve)
            {
                return;
            }
            (resolve.Checking, resolve.CheckFailed) = (false, failed);
            if (failed is null)
            {
                CheckMergeAgain(run);
            }
            else if (run.Summary is { } summary)
            {
                run.Summary = summary with { Merge = new MergeCheck(false, $"The check \"{run.Check}\" failed after the merge commit.") };
            }
        });
    }

    /// <summary>Undo the merge commit: the team branch goes back to before your branch was merged into it.</summary>
    public void UndoMergeCommit(string runId) => Change(runId, run =>
    {
        if (run.Finish is not null || run.Resolve is not { Commit: { } commit, Checking: false } resolve)
        {
            throw new TeamRuleException("There's no merge commit to undo.");
        }
        finish.UndoMergeCommit(run.LandingFolder, resolve.Before, commit);
        run.Resolve = null;
        CheckMergeAgain(run);
    });

    /// <summary>
    /// Whether Finish may merge into your branch: not while the conflicts are being settled (the merge not yet checked),
    /// nor while the check runs or after it failed on the merge commit.
    /// </summary>
    private static void CheckResolved(TeamRun run, FinishChoice choice)
    {
        if (choice.Changes != FinishChanges.Merge || run.Resolve is not { } resolve)
        {
            return;
        }
        if (resolve.Commit is null)
        {
            throw new TeamRuleException("Settle the conflicts and commit the merge first: the check runs on it.");
        }
        if (resolve.Checking || resolve.CheckFailed is not null)
        {
            throw new TeamRuleException(resolve.Checking ? "The check is still running on the merge commit." : "The check failed after the merge commit: undo it first.");
        }
    }

    /// <summary>The summary's numbers again: what the team branch changes, and whether it merges into yours now.</summary>
    private void CheckMergeAgain(TeamRun run)
    {
        if (run.Summary is { } summary)
        {
            run.Summary = summary with
            {
                Total = Try(() => finish.Changes(run.LandingFolder, run.BaseBranch, run.TeamBranch)),
                Merge = Try(() => finish.CanMerge(run.Folder, run.BaseBranch, run.TeamBranch)),
            };
        }
    }
}
