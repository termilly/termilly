using System.Globalization;
using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>A file changed on a worktree's branch, with the lines added and removed (0 for a binary file).</summary>
internal sealed record WorkFile(string Path, int Added, int Removed);

/// <summary>
/// What an agent's worktree holds: its branch and the one it came from, the commits and files on it, the files not
/// committed, and the files a merge would conflict in (null when this git can't say). From and Head are the commits
/// the branch parted at and stands at: between them is what the branch did.
/// </summary>
internal sealed record WorkInfo(string Branch, string Base, string From, string Head, int Commits, IReadOnlyList<WorkFile> Files, int Uncommitted, IReadOnlyList<string>? Conflicts, bool Exists);

/// <summary>A branch merged into the repository's: the merge's commit, the branch it went into, how many commits it brought.</summary>
internal sealed record MergedWork(string Commit, string Base, int Commits);

/// <summary>
/// The done card of an agent in a worktree (js/worktreedone.js): what its branch holds, merging it into the branch
/// the repository's folder is on, and undoing that merge while nothing came after it.
/// </summary>
internal sealed class WorktreeWork(LocalGit git)
{
    private const string Count = "--count";
    private const string NumStat = "--numstat";
    private const string Diff = "diff";
    /// <summary>A...B: what B changed since the two parted.</summary>
    private const string SinceParting = "...";
    private const string MergeTree = "merge-tree";
    private const string WriteTree = "--write-tree";
    private const string NoMessages = "--no-messages";
    /// <summary>A merge commit even when the branch could be moved forward: it is what Undo takes out.</summary>
    private const string NoFastForward = "--no-ff";
    private const string NoEdit = "--no-edit";
    /// <summary>Only the files a change added.</summary>
    private const string AddedOnly = "--diff-filter=A";
    private const string Contains = "--contains";
    /// <summary>diff's exit code says whether there is a difference; nothing is printed.</summary>
    private const string ExitCode = "--quiet";
    private const string Abort = "--abort";
    /// <summary>reset that keeps what isn't committed, and refuses where it would be lost.</summary>
    private const string Keep = "--keep";
    private const string FirstParent = "^1";
    /// <summary>merge-tree's exit code for a merge with conflicts (0: clean; anything else: it couldn't say).</summary>
    private const int ConflictsCode = 1;
    /// <summary>numstat's count for a binary file.</summary>
    private const string Binary = "-";
    /// <summary>numstat's line has three parts: added, removed, and the path (which may hold tabs of its own).</summary>
    private const int NumStatParts = 3;

    /// <summary>What the worktree's branch holds against the branch the repository's folder is on.</summary>
    public WorkInfo Info(string repo, string path, string branch)
    {
        var into = git.Text(repo, GitCommands.RevParse, GitCommands.Options.AbbrevRef, GitCommands.Head);
        var commits = int.Parse(git.Text(repo, GitCommands.RevList, Count, into + GitCommands.Range + branch), CultureInfo.InvariantCulture);
        var files = git.Text(repo, Diff, NumStat, into + SinceParting + branch).Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(FileOf).ToList();
        var exists = Directory.Exists(path);
        var uncommitted = exists ? git.Text(path, GitCommands.Status, GitCommands.Options.Porcelain).Split('\n', StringSplitOptions.RemoveEmptyEntries).Length : 0;
        var from = git.Text(repo, GitCommands.MergeBase, into, branch);
        var head = git.Text(repo, GitCommands.RevParse, branch);
        return new WorkInfo(branch, into, from, head, commits, files, uncommitted, commits > 0 ? Conflicts(repo, into, branch) : [], exists);
    }

    /// <summary>numstat's line: added, removed, path, with tabs between.</summary>
    private static WorkFile FileOf(string line)
    {
        var parts = line.TrimEnd('\r').Split('\t', NumStatParts);
        static int Lines(string count) => count == Binary ? 0 : int.Parse(count, CultureInfo.InvariantCulture);
        return new WorkFile(parts[^1], Lines(parts[0]), Lines(parts[1]));
    }

    /// <summary>The files merging the branch would conflict in; none for a clean merge; null when this git has no merge-tree that says.</summary>
    private List<string>? Conflicts(string repo, string into, string branch)
    {
        var result = git.Result(repo, MergeTree, WriteTree, GitCommands.NameOnly, NoMessages, into, branch);
        if (result.Succeeded)
        {
            return [];
        }
        // The tree it wrote comes first, then the files in conflict.
        return result.ExitCode == ConflictsCode
            ? result.Text.Split('\n', StringSplitOptions.RemoveEmptyEntries).Skip(1).Select(l => l.TrimEnd('\r')).ToList()
            : null;
    }

    /// <summary>
    /// Merges the branch into the one the repository's folder is on, as a merge commit: <paramref name="expected"/>,
    /// the branch the card named (refused when the folder is on another by now, or in a merge of its own). A merge
    /// git can't finish (a conflict, or files in the folder that are in its way) is taken back: IOException says why.
    /// </summary>
    public MergedWork Merge(string repo, string branch, string expected)
    {
        var into = git.Text(repo, GitCommands.RevParse, GitCommands.Options.AbbrevRef, GitCommands.Head);
        if (into != expected)
        {
            throw new IOException($"The repository's folder is on {into} now, not {expected}. Nothing was merged.");
        }
        if (Worktrees.InMerge(git, repo))
        {
            throw new IOException("The repository's folder is in the middle of a merge. Finish or abort it first.");
        }
        var commits = int.Parse(git.Text(repo, GitCommands.RevList, Count, into + GitCommands.Range + branch), CultureInfo.InvariantCulture);
        if (commits == 0)
        {
            throw new IOException($"{branch} has nothing that isn't in {into}.");
        }
        if (InTheWay(repo, into, branch) is { } file)
        {
            throw new IOException($"{file} in the repository's folder isn't in git and would be overwritten. Nothing was merged.");
        }
        try
        {
            git.Text(repo, GitCommands.Merge, NoFastForward, NoEdit, branch);
        }
        catch (IOException e)
        {
            if (Worktrees.InMerge(git, repo))
            {
                git.Text(repo, GitCommands.Merge, Abort);
                throw new IOException($"{branch} conflicts with {into}. Nothing was merged.", e);
            }
            throw;
        }
        return new MergedWork(git.Text(repo, GitCommands.RevParse, GitCommands.Head), into, commits);
    }

    /// <summary>
    /// A file of the user's that git doesn't track (an ignored .env) where the branch adds one of that name: git's
    /// merge would overwrite an ignored file without a word. Null when nothing is in the way.
    /// </summary>
    private string? InTheWay(string repo, string into, string branch)
    {
        var there = git.Text(repo, Diff, GitCommands.NameOnly, AddedOnly, into + SinceParting + branch).Split('\n', StringSplitOptions.RemoveEmptyEntries)
            .Select(p => p.TrimEnd('\r')).Where(p => File.Exists(Path.Combine(repo, p))).ToList();
        if (there.Count == 0)
        {
            return null;
        }
        var tracked = git.Text(repo, [GitCommands.ListFiles, GitCommands.Options.Paths, .. there]).Split('\n').Select(p => p.TrimEnd('\r')).ToHashSet(StringComparer.Ordinal);
        return there.FirstOrDefault(p => !tracked.Contains(p));
    }

    /// <summary>
    /// Takes a merge out again: the repository's branch goes back to where it was before it, and what isn't committed
    /// in the folder stays. Refused once anything came after the merge, the folder is on another branch, the merge
    /// was pushed, or changes are staged (taking the merge out would unstage them).
    /// </summary>
    public void UndoMerge(string repo, string commit, string into)
    {
        if (git.Text(repo, GitCommands.RevParse, GitCommands.Options.AbbrevRef, GitCommands.Head) != into)
        {
            throw new IOException($"The repository's folder isn't on {into} now. The merge can't be undone here.");
        }
        if (git.Text(repo, GitCommands.RevParse, GitCommands.Head) != commit)
        {
            throw new IOException("Something was committed after the merge. It can't be undone here.");
        }
        if (git.Text(repo, GitCommands.Branch, GitCommands.Recursive, Contains, commit).Length > 0)
        {
            throw new IOException("The merge was pushed. It can't be undone here.");
        }
        if (!git.Result(repo, Diff, GitCommands.Cached, ExitCode).Succeeded)
        {
            throw new IOException("Changes are staged in the repository's folder. Commit or unstage them, then undo the merge.");
        }
        git.Text(repo, GitCommands.Reset, Keep, commit + FirstParent);
    }
}
