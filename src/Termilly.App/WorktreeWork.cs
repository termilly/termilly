using System.Globalization;
using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>A file changed on a worktree's branch, with the lines added and removed (0 for a binary file).</summary>
internal sealed record WorkFile(string Path, int Added, int Removed);

/// <summary>
/// What an agent's worktree holds: its branch and the one it came from, the commits and files on it, the files not
/// committed (but for copies of the repository's own, see <see cref="WorktreeCopies"/>, and the ignored ones that are someone's, see <see cref="WorktreeIgnored"/>), and the files a merge would conflict in (null when this git can't say). From and Head are the commits
/// the branch parted at and stands at: between them is what the branch did.
/// </summary>
/// <summary>One of the agent's commits, for the pull request dialog's list.</summary>
internal sealed record WorkCommit(string Hash, string Subject);

/// <summary>The agent's commits, newest first, as many as the dialog lists; Total: all of them.</summary>
internal sealed record WorkCommits(IReadOnlyList<WorkCommit> Commits, int Total);

internal sealed record WorkInfo(string Branch, string Base, string From, string Head, int Commits, IReadOnlyList<WorkFile> Files, int Uncommitted, IReadOnlyList<string>? Conflicts, bool Exists,
    bool BaseOnRemote = false, int Behind = 0, int? Ahead = null, long EditedAt = 0, int Ignored = 0, bool Merging = false);

/// <summary>
/// The done card of an agent in a worktree (js/worktreedone.js): what its branch holds against a branch, whether a
/// merge would conflict, and whether a file a merge would bring is in the way (merging is WorktreeMerger.cs).
/// </summary>
internal sealed partial class WorktreeWork(LocalGit git)
{
    private const string Count = "--count";
    private const string NumStat = "--numstat";
    internal const string Diff = "diff";
    /// <summary>A...B: what B changed since the two parted.</summary>
    private const string SinceParting = "...";
    private const string Untracked = "--others";
    private const string NotIgnored = "--exclude-standard";
    internal const string MergeTree = "merge-tree";
    internal const string WriteTree = "--write-tree";
    private const string NoMessages = "--no-messages";
    /// <summary>Only the files a change added.</summary>
    private const string AddedOnly = "--diff-filter=A";
    /// <summary>A file moved counts as one taken away and one added: git merges look at each place.</summary>
    internal const string NoRenames = "--no-renames";
    /// <summary>merge-tree's exit code for a merge with conflicts (0: clean; anything else: it couldn't say).</summary>
    private const int ConflictsCode = 1;
    /// <summary>numstat's count for a binary file.</summary>
    private const string Binary = "-";
    /// <summary>numstat's line has three parts: added, removed, and the path (which may hold tabs of its own).</summary>
    private const int NumStatParts = 3;
    /// <summary>The most commits the pull request dialog lists; its filter finds among these.</summary>
    private const int MostCommits = 1000;
    private const string MaxCount = "--max-count=";
    private const string CommitLine = "--format=%H%x00%s";
    private const string CheckRefFormat = "check-ref-format";
    private const string BranchOption = "--branch";
    /// <summary>origin's copies of the branches: the remote the card means (pushes and pull requests go there).</summary>
    private const string OriginPrefix = "refs/remotes/origin/";

    /// <summary>What the worktree's branch holds against its base (<see cref="Worktrees.BaseOf"/>).</summary>
    /// <param name="since">
    /// Where the branch was at the card's last merge: only what came after it counts (a squash leaves the branch's
    /// commits out of the base). Ignored unless the branch still holds it.
    /// </param>
    /// <summary>The agent's commits on <paramref name="branch"/> that <paramref name="into"/> hasn't, newest first (at most <see cref="MostCommits"/>).</summary>
    public WorkCommits Commits(string repo, string branch, string? into)
    {
        RequireBranchName(git, repo, branch);
        if (into is not null)
        {
            RequireBranchName(git, repo, into);
        }
        into = Worktrees.BaseOf(git, repo, into);
        var range = LocalOrAsIs(git, repo, into) + GitCommands.Range + Heads(branch);
        var commits = git.Text(repo, GitCommands.Log, CommitLine, MaxCount + MostCommits.ToString(CultureInfo.InvariantCulture), range)
            .Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(l => l.TrimEnd('\r').Split('\0')).Where(p => p.Length == 2)
            .Select(p => new WorkCommit(p[0], p[1])).ToList();
        return new WorkCommits(commits, int.Parse(git.Text(repo, GitCommands.RevList, Count, range), CultureInfo.InvariantCulture));
    }

    /// <summary>
    /// Refuses what isn't a plain branch name: one that git would read as an option ("--output=x") or as a revision
    /// ("main~1") never reaches it as a branch.
    /// </summary>
    internal static void RequireBranchName(LocalGit git, string repo, string name)
    {
        if (name.StartsWith('-') || !git.Result(repo, CheckRefFormat, BranchOption, name).Succeeded)
        {
            throw new IOException($"{name} isn't a branch name.");
        }
    }

    /// <param name="ignored">Also count the ignored files that are someone's (<see cref="WorktreeIgnored"/>): only closing a terminal asks, as it reads them.</param>
    public WorkInfo Info(string repo, string path, string branch, string? into = null, string? since = null, bool ignored = false)
    {
        into = Worktrees.BaseOf(git, repo, into);
        // By their full names: a tag named like either is never what is meant.
        var (i, b) = (LocalOrAsIs(git, repo, into), Heads(branch));
        var after = since is not null && CommitId().IsMatch(since)
            && git.Result(repo, GitCommands.MergeBase, GitCommands.IsAncestor, since, b).Succeeded ? since : null;
        var commits = int.Parse(git.Text(repo, GitCommands.RevList, Count, (after ?? i) + GitCommands.Range + b), CultureInfo.InvariantCulture);
        var files = git.Text(repo, Diff, NumStat, after is null ? i + SinceParting + b : after + GitCommands.Range + b)
            .Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(FileOf).ToList();
        var exists = Directory.Exists(path);
        var uncommitted = exists ? WorktreeCopies.CountOthers(git, path, repo) : 0;
        var from = after ?? git.Text(repo, GitCommands.MergeBase, i, b);
        var head = git.Text(repo, GitCommands.RevParse, b);
        var behind = int.Parse(git.Text(repo, GitCommands.RevList, Count, b + GitCommands.Range + i), CultureInfo.InvariantCulture);
        var remote = RemoteOf(repo, into);
        int? ahead = remote is null ? null : int.Parse(git.Text(repo, GitCommands.RevList, Count, remote + GitCommands.Range + i), CultureInfo.InvariantCulture);
        return new WorkInfo(branch, into, from, head, commits, files, uncommitted, commits > 0 ? Conflicts(repo, i, b) : [], exists,
            remote is not null, behind, ahead, uncommitted > 0 ? EditedAt(path) : 0,
            exists && ignored ? WorktreeIgnored.Count(git, path, repo) : 0, exists && Worktrees.InMerge(git, path));
    }

    /// <summary>
    /// When the files not committed were last edited, in Unix milliseconds: their count alone doesn't tell that an agent
    /// went on with the same ones. 0 when none is there any more (deleted).
    /// </summary>
    private long EditedAt(string path)
    {
        var changed = git.Text(path, Diff, GitCommands.NameOnly, GitCommands.Options.NulTerminated, GitCommands.Head);
        var added = git.Text(path, GitCommands.ListFiles, GitCommands.Options.NulTerminated, Untracked, NotIgnored);
        return changed.Split('\0').Concat(added.Split('\0')).Where(f => f.Length > 0).Select(f => new FileInfo(Path.Combine(path, f)))
            .Where(f => f.Exists).Select(f => new DateTimeOffset(f.LastWriteTimeUtc).ToUnixTimeMilliseconds()).DefaultIfEmpty().Max();
    }

    /// <summary>
    /// origin's copy of the branch, or null: with one, pushing a branch made from it publishes only what's new, and
    /// the merged card says how far ahead of it the branch is.
    /// </summary>
    private string? RemoteOf(string repo, string branch) =>
        git.Result(repo, GitCommands.RevParse, GitCommands.Verify, GitCommands.QuietLong, OriginPrefix + branch).Succeeded ? OriginPrefix + branch : null;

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
    /// A file of the user's that git doesn't track (an ignored .env) where the branch adds one of that name: git's
    /// merge would overwrite an ignored file without a word. Null when nothing is in the way.
    /// </summary>
    internal static string? InTheWay(LocalGit git, string repo, string into, string branch)
    {
        var there = git.Text(repo, Diff, GitCommands.NameOnly, NoRenames, AddedOnly, LocalOrAsIs(git, repo, into) + SinceParting + Heads(branch)).Split('\n', StringSplitOptions.RemoveEmptyEntries)
            .Select(p => p.TrimEnd('\r')).Where(p => File.Exists(Path.Combine(repo, p))).ToList();
        if (there.Count == 0)
        {
            return null;
        }
        var tracked = git.Text(repo, [GitCommands.ListFiles, GitCommands.Options.Paths, .. there]).Split('\n').Select(p => p.TrimEnd('\r')).ToHashSet(StringComparer.Ordinal);
        return there.FirstOrDefault(p => !tracked.Contains(p));
    }

    /// <summary>
    /// The files with changes that aren't committed in a folder which merging the branch would change too: git refuses
    /// such a merge, in words that name no way out. Empty when nothing is in the way.
    /// </summary>
    internal static IReadOnlyList<string> ChangedInTheWay(LocalGit git, string folder, string into, string branch)
    {
        var mine = Names(git.Text(folder, Diff, GitCommands.NameOnly, NoRenames, GitCommands.Head));
        if (mine.Count == 0)
        {
            return [];
        }
        var theirs = Names(git.Text(folder, Diff, GitCommands.NameOnly, NoRenames, LocalOrAsIs(git, folder, into) + SinceParting + Heads(branch))).ToHashSet(StringComparer.Ordinal);
        return mine.Where(theirs.Contains).ToList();
    }

    /// <summary>Why a merge is refused over them, for the card; null when there are none.</summary>
    internal static string? ChangedInTheWaySays(IReadOnlyList<string> files)
    {
        return files.Count switch
        {
            0 => null,
            1 => $"{files[0]} has changes that aren't committed in the repository's folder, and the merge changes it too. Nothing was merged.",
            _ => $"{files[0]} and {CompactCount(files.Count - 1)} have changes that aren't committed in the repository's folder, and the merge changes them too. Nothing was merged.",
        };
    }

    private static string CompactCount(int more) => $"{more.ToString(System.Globalization.CultureInfo.InvariantCulture)} more {(more == 1 ? "file" : "files")}";

    private static List<string> Names(string lines) => lines.Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(p => p.TrimEnd('\r')).ToList();

    /// <summary>A local branch by its full name: a tag named like it is never what is meant.</summary>
    internal static string Heads(string branch) => GitCommands.Refs.HeadsPrefix + branch;

    /// <summary>A base by its full name when it is a local branch; one of origin's (a fresh clone's origin/develop) as it is.</summary>
    private static string LocalOrAsIs(LocalGit git, string repo, string name) =>
        git.Result(repo, GitCommands.RevParse, GitCommands.Verify, GitCommands.QuietLong, Heads(name)).Succeeded ? Heads(name) : name;

    /// <summary>A commit's full or short id: nothing else reaches git as one.</summary>
    [System.Text.RegularExpressions.GeneratedRegex("^[0-9a-f]{7,64}$")]
    internal static partial System.Text.RegularExpressions.Regex CommitId();
}
