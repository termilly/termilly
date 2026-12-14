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

    /// <summary>Merges <paramref name="branch"/> (its worktree at <paramref name="path"/>) into <paramref name="into"/>.</summary>
    public MergedWork Merge(string repo, string path, string branch, string into, string kind, string? message)
    {
        if (into == branch || !git.Result(repo, GitCommands.RevParse, GitCommands.Verify, GitCommands.QuietLong, GitCommands.Refs.HeadsPrefix + into).Succeeded)
        {
            throw new IOException($"{into} isn't a branch here to merge into.");
        }
        var commits = CountOf(repo, into + GitCommands.Range + branch);
        if (commits == 0)
        {
            throw new IOException($"{branch} has nothing that isn't in {into}.");
        }
        var folder = CheckedOutIn(repo, into);
        if (folder is not null && !SameFolder(folder, repo))
        {
            throw new IOException($"{into} is checked out in {folder}. Merge it there, or pick another branch.");
        }
        var before = git.Text(repo, GitCommands.RevParse, into);
        if (kind == SettingValues.MergeKind.Rebase)
        {
            return RebaseOnto(repo, path, branch, into, before, commits, folder is not null);
        }
        var place = folder is not null ? MergePlaces.Here : MergePlaces.Aside;
        var commit = folder is not null ? MergeIn(repo, branch, into, kind, message) : InTemporaryWorktree(repo, into, f => MergeIn(f, branch, into, kind, message));
        return new MergedWork(commit, into, commits, before, place, git.Text(repo, GitCommands.RevParse, branch));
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
        if (Worktrees.InMerge(git, folder))
        {
            throw new IOException("The repository's folder is in the middle of a merge. Finish or abort it first.");
        }
        if (WorktreeWork.InTheWay(git, folder, into, branch) is { } file)
        {
            throw new IOException($"{file} in the repository's folder isn't in git and would be overwritten. Nothing was merged.");
        }
        var squash = kind == SettingValues.MergeKind.Squash;
        try
        {
            string[] merge = squash ? [GitCommands.Merge, SquashOption, branch] : [GitCommands.Merge, NoFastForward, NoEdit, branch];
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
            git.Text(folder, Commit, MessageOption, string.IsNullOrWhiteSpace(message) ? branch : message.Trim());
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
        try
        {
            git.Text(path, Rebase, into);
        }
        catch (IOException e)
        {
            git.Result(path, Rebase, Abort);
            throw new IOException($"{branch} conflicts with {into}, or its worktree has changes not committed. Nothing was merged.", e);
        }
        var head = git.Text(repo, GitCommands.RevParse, branch);
        if (here)
        {
            if (WorktreeWork.InTheWay(git, repo, into, branch) is { } file)
            {
                throw new IOException($"{file} in the repository's folder isn't in git and would be overwritten. The branch was rebased, nothing was merged.");
            }
            git.Text(repo, GitCommands.Merge, FastForwardOnly, branch);
        }
        else
        {
            git.Text(repo, GitCommands.UpdateRef, GitCommands.Refs.HeadsPrefix + into, head, before);
        }
        return new MergedWork(head, into, commits, before, here ? MergePlaces.Here : MergePlaces.Moved, head);
    }

    /// <summary>
    /// Update the branch: <paramref name="into"/>'s new commits merged into the agent's branch in its worktree. False,
    /// and nothing changed, when they conflict: the agent is asked instead.
    /// </summary>
    public bool Update(string path, string into)
    {
        if (!git.Result(path, GitCommands.RevParse, GitCommands.Verify, GitCommands.QuietLong, GitCommands.Refs.HeadsPrefix + into).Succeeded)
        {
            throw new IOException($"{into} isn't a branch here.");
        }
        try
        {
            git.Text(path, GitCommands.Merge, NoEdit, into);
            return true;
        }
        catch (IOException) when (Worktrees.InMerge(git, path))
        {
            git.Text(path, GitCommands.Merge, Abort);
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
        var back = string.IsNullOrEmpty(before) ? commit + "^1" : before;
        var folder = CheckedOutIn(repo, into);
        if (folder is not null && !SameFolder(folder, repo))
        {
            throw new IOException($"{into} is checked out in {folder} now. The merge can't be undone here.");
        }
        if (git.Text(repo, GitCommands.RevParse, GitCommands.Refs.HeadsPrefix + into) != commit)
        {
            throw new IOException("Something was committed after the merge. It can't be undone here.");
        }
        if (git.Text(repo, GitCommands.Branch, GitCommands.Recursive, Contains, commit).Length > 0)
        {
            throw new IOException("The merge was pushed. It can't be undone here.");
        }
        if (folder is null)
        {
            git.Text(repo, GitCommands.UpdateRef, GitCommands.Refs.HeadsPrefix + into, back, commit);
            return;
        }
        if (!git.Result(repo, WorktreeWork.Diff, GitCommands.Cached, GitCommands.QuietLong).Succeeded)
        {
            throw new IOException("Changes are staged in the repository's folder. Commit or unstage them, then undo the merge.");
        }
        git.Text(repo, GitCommands.Reset, Keep, back);
    }
}
