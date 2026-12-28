using System.Globalization;
using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>How a merge from the done card reached its branch (the card says which).</summary>
internal static class MergePlaces
{
    /// <summary>In the repository's folder, which is on that branch.</summary>
    public const string Here = "here";
    /// <summary>The branch, checked out nowhere, moved ahead to the work (a fast-forward): no folder was touched.</summary>
    public const string Moved = "moved";
    /// <summary>In a worktree of its own, made for the merge and removed after it.</summary>
    public const string Aside = "aside";
}

/// <summary>
/// A merge from the done card. Commit: what the branch is at after it; Before: where it was (what Undo puts it back to);
/// Commits: how many of the agent's commits it brought; Place: <see cref="MergePlaces"/>; Head: where the agent's branch
/// was then (rebased, it moved), from which the next round's commits are counted.
/// </summary>
internal sealed record MergedWork(string Commit, string Base, int Commits, string Before, string Place, string Head);

/// <summary>A merge refused over changes not committed in the repository's folder: the card says how to go on.</summary>
internal sealed class UncommittedInTheWayException(string message) : IOException(message);

/// <summary>
/// Merges an agent's branch into any local branch, as the done card asks (research/mockups/worktrees-finish, 2): with a
/// merge commit, squashed into one commit, or rebased on top. Into the branch the repository's folder is on it's done
/// there; into one checked out nowhere, a fast-forward moves it, and anything else is done in a worktree made for it.
/// A merge that would conflict leaves everything as it was. Undo puts the branch back while nothing came after.
/// </summary>
internal sealed class WorktreeMerger(LocalGit git)
{
    private const string Count = "--count";
    private const string NoFastForward = "--no-ff";
    private const string FastForwardOnly = "--ff-only";
    private const string NoEdit = "--no-edit";
    private const string SquashOption = "--squash";
    private const string Commit = "commit";
    private const string MessageOption = "-m";
    private const string Rebase = "rebase";
    private const string Abort = "--abort";
    private const string ResetMerge = "--merge";
    private const string Keep = "--keep";
    /// <summary>ls-files: the files in conflict.</summary>
    private const string Unmerged = "--unmerged";
    private const string Contains = "--contains";
    private const string WorktreeLine = "worktree ";
    private const string BranchLine = "branch ";
    private const string TempPrefix = "termilly-merge-";
    /// <summary>merge: never over a file of the user's that git ignores.</summary>
    private const string NoOverwriteIgnore = "--no-overwrite-ignore";
    private const string RebaseMergeDir = "rebase-merge";
    private const string RebaseApplyDir = "rebase-apply";
    private const string Busy = "is in the middle of a merge, rebase or cherry-pick. Finish or abort it first.";

    private const string CherryPickHead = "CHERRY_PICK_HEAD";
    private const string RevertHead = "REVERT_HEAD";

    private static string Heads(string branch) => WorktreeWork.Heads(branch);

    /// <summary>Merges <paramref name="branch"/> (its worktree at <paramref name="path"/>) into <paramref name="into"/>.</summary>
    public MergedWork Merge(string repo, string path, string branch, string into, string kind, string? message)
    {
        if (into == branch || !git.Result(repo, GitCommands.RevParse, GitCommands.Verify, GitCommands.QuietLong, GitCommands.Refs.HeadsPrefix + into).Succeeded)
        {
            throw new IOException($"{into} isn't a branch here to merge into.");
        }
        var commits = CountOf(repo, Heads(into) + GitCommands.Range + Heads(branch));
        if (commits == 0)
        {
            throw new IOException($"{branch} has nothing that isn't in {into}.");
        }
        var folder = CheckedOutIn(repo, into);
        if (folder is not null && !SameFolder(folder, repo))
        {
            throw new IOException($"{into} is checked out in {folder}. Merge it there, or pick another branch.");
        }
        var before = git.Text(repo, GitCommands.RevParse, Heads(into));
        if (kind == SettingValues.MergeKind.Rebase)
        {
            return RebaseOnto(repo, path, branch, into, before, commits, folder is not null);
        }
        var place = folder is not null ? MergePlaces.Here : MergePlaces.Aside;
        var commit = folder is not null ? MergeIn(repo, branch, into, kind, message) : InTemporaryWorktree(repo, into, f => MergeIn(f, branch, into, kind, message));
        return new MergedWork(commit, into, commits, before, place, git.Text(repo, GitCommands.RevParse, Heads(branch)));
    }

    /// <summary>Whether a folder has a merge, rebase or cherry-pick of its own going: nothing is started over it.</summary>
    private bool InTheMiddle(string folder) =>
        Worktrees.InMerge(git, folder) || HasUnmerged(folder) || new[] { CherryPickHead, RevertHead }.Any(h => Has(folder, h))
        || new[] { RebaseMergeDir, RebaseApplyDir }.Any(d => Directory.Exists(GitPathOf(folder, d)));

    /// <summary>Whether a ref like CHERRY_PICK_HEAD is there: a pick the user has going, conflicts resolved or not.</summary>
    private bool Has(string folder, string name) => git.Result(folder, GitCommands.RevParse, GitCommands.Options.Quiet, GitCommands.Verify, name).Succeeded;

    private string GitPathOf(string folder, string name) => Path.GetFullPath(git.Text(folder, GitCommands.RevParse, GitCommands.GitPath, name), folder);

    /// <summary>Refuses a worktree that isn't on the agent's branch any more: what's done there would be to another branch.</summary>
    private void RequireOn(string path, string branch)
    {
        var on = git.Result(path, GitCommands.SymbolicRef, GitCommands.Options.Quiet, GitCommands.Head);
        if (!on.Succeeded || System.Text.Encoding.UTF8.GetString(on.Output).Trim() != Heads(branch))
        {
            throw new IOException($"The worktree isn't on {branch} any more. Nothing was changed.");
        }
    }

    private int CountOf(string repo, string range) =>
        int.Parse(git.Text(repo, GitCommands.RevList, Count, range), CultureInfo.InvariantCulture);

    /// <summary>The folder a branch is checked out in, or null.</summary>
    private string? CheckedOutIn(string repo, string branch)
    {
        string? folder = null;
        foreach (var line in git.Text(repo, GitCommands.Worktree, GitCommands.List, GitCommands.Porcelain).Split('\n').Select(l => l.TrimEnd('\r')))
        {
            if (line.StartsWith(WorktreeLine, StringComparison.Ordinal))
            {
                folder = line[WorktreeLine.Length..];
            }
            else if (line == BranchLine + GitCommands.Refs.HeadsPrefix + branch)
            {
                return folder;
            }
        }
        return null;
    }

    private static bool SameFolder(string a, string b) => string.Equals(Path.GetFullPath(a).TrimEnd('/', '\\'), Path.GetFullPath(b).TrimEnd('/', '\\'),
        OperatingSystem.IsWindows() || OperatingSystem.IsMacOS() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal);

    /// <summary>A merge commit, or one squashed commit, in a folder on <paramref name="into"/>; nothing changes when it would conflict.</summary>
    private string MergeIn(string folder, string branch, string into, string kind, string? message)
    {
        if (InTheMiddle(folder))
        {
            throw new IOException($"The repository's folder {Busy}");
        }
        if (WorktreeWork.InTheWay(git, folder, into, branch) is { } file)
        {
            throw new IOException($"{file} in the repository's folder isn't in git and would be overwritten. Nothing was merged.");
        }
        if (WorktreeWork.ChangedInTheWaySays(WorktreeWork.ChangedInTheWay(git, folder, into, branch)) is { } changed)
        {
            throw new UncommittedInTheWayException(changed);
        }
        var squash = kind == SettingValues.MergeKind.Squash;
        try
        {
            string[] merge = squash ? [GitCommands.Merge, SquashOption, NoOverwriteIgnore, Heads(branch)] : [GitCommands.Merge, NoFastForward, NoEdit, NoOverwriteIgnore, Heads(branch)];
            git.Text(folder, merge);
        }
        catch (IOException e) when (Worktrees.InMerge(git, folder) || HasUnmerged(folder))
        {
            // A squash leaves no MERGE_HEAD, only files in conflict; reset --merge takes either back to how it was. A
            // merge git refused before it began (changes of the user's in its way) changed nothing: its own words stand.
            git.Text(folder, GitCommands.Reset, ResetMerge);
            throw new IOException($"{branch} conflicts with {into}. Nothing was merged.", e);
        }
        if (squash)
        {
            try
            {
                git.Text(folder, Commit, MessageOption, string.IsNullOrWhiteSpace(message) ? branch : message.Trim());
            }
            catch (IOException e)
            {
                // A commit hook said no: the squash's changes go out of the user's folder again.
                git.Text(folder, GitCommands.Reset, ResetMerge);
                throw new IOException($"The commit was refused, so nothing was merged: {e.Message}", e);
            }
        }
        return git.Text(folder, GitCommands.RevParse, GitCommands.Head);
    }

    /// <summary>The agent's commits rebased onto <paramref name="into"/> in its worktree, then the branch moved up to them.</summary>
    private MergedWork RebaseOnto(string repo, string path, string branch, string into, string before, int commits, bool here)
    {
        if (!Directory.Exists(path))
        {
            throw new IOException("The worktree is gone, so its commits can't be rebased. Merge or squash instead.");
        }
        RequireOn(path, branch);
        if (InTheMiddle(path))
        {
            throw new IOException($"The worktree {Busy}");
        }
        // Before the branch is rewritten: the folder it then goes into must be free too.
        if (here && InTheMiddle(repo))
        {
            throw new IOException($"The repository's folder {Busy}");
        }
        if (here && WorktreeWork.ChangedInTheWaySays(WorktreeWork.ChangedInTheWay(git, repo, into, branch)) is { } changed)
        {
            throw new UncommittedInTheWayException(changed);
        }
        try
        {
            git.Text(path, Rebase, Heads(into));
        }
        catch (IOException e)
        {
            git.Result(path, Rebase, Abort);
            throw new IOException($"{branch} conflicts with {into}, or its worktree has changes not committed. Nothing was merged.", e);
        }
        var head = git.Text(repo, GitCommands.RevParse, Heads(branch));
        if (here)
        {
            if (WorktreeWork.InTheWay(git, repo, into, branch) is { } file)
            {
                throw new IOException($"{file} in the repository's folder isn't in git and would be overwritten. The branch was rebased, nothing was merged.");
            }
            git.Text(repo, GitCommands.Merge, FastForwardOnly, NoOverwriteIgnore, Heads(branch));
        }
        else
        {
            git.Text(repo, GitCommands.UpdateRef, Heads(into), head, before);
        }
        return new MergedWork(head, into, commits, before, here ? MergePlaces.Here : MergePlaces.Moved, head);
    }

    /// <summary>
    /// Brings <paramref name="branch"/> up to origin's copy, just fetched: in the repository's folder when it's on it,
    /// else by moving the branch. Refused when the branch has commits origin hasn't, or is checked out elsewhere.
    /// </summary>
    public void FastForward(string repo, string branch)
    {
        var remote = GitCommands.Refs.RemotesPrefix + GitCommands.Origin + "/" + branch;
        var folder = CheckedOutIn(repo, branch);
        if (folder is not null && !SameFolder(folder, repo))
        {
            throw new IOException($"{branch} is checked out in {folder}. Pull it there.");
        }
        var mine = git.Text(repo, GitCommands.RevParse, Heads(branch));
        if (!git.Result(repo, GitCommands.MergeBase, GitCommands.IsAncestor, mine, remote).Succeeded)
        {
            throw new IOException($"{branch} has commits origin hasn't. Nothing was pulled.");
        }
        if (folder is null)
        {
            git.Text(repo, GitCommands.UpdateRef, Heads(branch), remote, mine);
            return;
        }
        if (InTheMiddle(repo))
        {
            throw new IOException($"The repository's folder {Busy}");
        }
        git.Text(repo, GitCommands.Merge, FastForwardOnly, NoOverwriteIgnore, remote);
    }

    /// <summary>
    /// Update the branch: <paramref name="into"/>'s new commits merged into the agent's branch in its worktree. False,
    /// and nothing changed, when they conflict: the agent is asked instead. With <paramref name="keepConflicts"/> (the
    /// card's Resolve in Git) a conflicting merge is left in the worktree for the Git window, and one already under way
    /// stays as it is.
    /// </summary>
    public bool Update(string path, string into, bool keepConflicts = false)
    {
        if (!git.Result(path, GitCommands.RevParse, GitCommands.Verify, GitCommands.QuietLong, Heads(into)).Succeeded)
        {
            throw new IOException($"{into} isn't a branch here.");
        }
        if (InTheMiddle(path))
        {
            return keepConflicts ? false : throw new IOException($"The worktree {Busy}");
        }
        try
        {
            git.Text(path, GitCommands.Merge, NoEdit, NoOverwriteIgnore, Heads(into));
            return true;
        }
        catch (IOException) when (Worktrees.InMerge(git, path))
        {
            if (!keepConflicts)
            {
                git.Text(path, GitCommands.Merge, Abort);
            }
            return false;
        }
    }

    private bool HasUnmerged(string folder) => git.Text(folder, GitCommands.ListFiles, Unmerged).Length > 0;

    /// <summary>Does <paramref name="work"/> in a worktree on <paramref name="branch"/> made for it, removed after.</summary>
    private string InTemporaryWorktree(string repo, string branch, Func<string, string> work)
    {
        var folder = Path.Combine(Path.GetTempPath(), TempPrefix + Guid.NewGuid().ToString("N"));
        git.Text(repo, GitCommands.Worktree, GitCommands.Add, GitCommands.Options.Quiet, folder, branch);
        try
        {
            return work(folder);
        }
        finally
        {
            git.Result(repo, GitCommands.Worktree, GitCommands.RemoveWorktree, GitCommands.Options.Force, folder);
        }
    }

    /// <summary>
    /// Puts <paramref name="into"/> back where it was before the merge (<paramref name="before"/>; null for a merge
    /// recorded before it was kept: the merge commit's first parent), while it's still at <paramref name="commit"/>,
    /// wasn't pushed, and, on the folder's branch, nothing is staged there.
    /// </summary>
    public void Undo(string repo, string commit, string into, string? before)
    {
        if (!WorktreeWork.CommitId().IsMatch(commit) || (!string.IsNullOrEmpty(before) && !WorktreeWork.CommitId().IsMatch(before)))
        {
            throw new IOException("The merge isn't one this card knows. It can't be undone here.");
        }
        var back = string.IsNullOrEmpty(before) ? commit + "^1" : before;
        if (!git.Result(repo, GitCommands.MergeBase, GitCommands.IsAncestor, back, commit).Succeeded || git.Text(repo, GitCommands.RevParse, back) == commit)
        {
            throw new IOException("The branch wasn't there before the merge. It can't be undone here.");
        }
        var folder = CheckedOutIn(repo, into);
        if (folder is not null && !SameFolder(folder, repo))
        {
            throw new IOException($"{into} is checked out in {folder} now. The merge can't be undone here.");
        }
        if (git.Text(repo, GitCommands.RevParse, Heads(into)) != commit)
        {
            throw new IOException("Something was committed after the merge. It can't be undone here.");
        }
        if (git.Text(repo, GitCommands.Branch, GitCommands.Recursive, Contains, commit).Length > 0)
        {
            throw new IOException("The merge was pushed. It can't be undone here.");
        }
        if (folder is null)
        {
            git.Text(repo, GitCommands.UpdateRef, Heads(into), back, commit);
            return;
        }
        if (!git.Result(repo, WorktreeWork.Diff, GitCommands.Cached, GitCommands.QuietLong).Succeeded)
        {
            throw new IOException("Changes are staged in the repository's folder. Commit or unstage them, then undo the merge.");
        }
        git.Text(repo, GitCommands.Reset, Keep, back);
    }
}
