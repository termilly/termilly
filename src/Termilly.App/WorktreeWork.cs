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
internal sealed record WorkInfo(string Branch, string Base, string From, string Head, int Commits, IReadOnlyList<WorkFile> Files, int Uncommitted, IReadOnlyList<string>? Conflicts, bool Exists,
    bool BaseOnRemote = false, int Behind = 0, int? Ahead = null);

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
    private const string MergeTree = "merge-tree";
    private const string WriteTree = "--write-tree";
    private const string NoMessages = "--no-messages";
    /// <summary>Only the files a change added.</summary>
    private const string AddedOnly = "--diff-filter=A";
    /// <summary>merge-tree's exit code for a merge with conflicts (0: clean; anything else: it couldn't say).</summary>
    private const int ConflictsCode = 1;
    /// <summary>numstat's count for a binary file.</summary>
    private const string Binary = "-";
    /// <summary>numstat's line has three parts: added, removed, and the path (which may hold tabs of its own).</summary>
    private const int NumStatParts = 3;
    private const string ForEachRef = "for-each-ref";
    private const string RefName = "--format=%(refname)";
    private const string RemotesPrefix = "refs/remotes/";
    /// <summary>refs/remotes/&lt;remote&gt;/: the slashes before a branch's own.</summary>
    private const int RemoteRefSlashes = 3;

    /// <summary>What the worktree's branch holds against its base (<see cref="Worktrees.BaseOf"/>).</summary>
    /// <param name="since">
    /// Where the branch was at the card's last merge: only what came after it counts (a squash leaves the branch's
    /// commits out of the base). Ignored unless the branch still holds it.
    /// </param>
    public WorkInfo Info(string repo, string path, string branch, string? into = null, string? since = null)
    {
        into = Worktrees.BaseOf(git, repo, into);
        var after = since is not null && CommitId().IsMatch(since)
            && git.Result(repo, GitCommands.MergeBase, GitCommands.IsAncestor, since, branch).Succeeded ? since : null;
        var commits = int.Parse(git.Text(repo, GitCommands.RevList, Count, (after ?? into) + GitCommands.Range + branch), CultureInfo.InvariantCulture);
        var files = git.Text(repo, Diff, NumStat, after is null ? into + SinceParting + branch : after + GitCommands.Range + branch)
            .Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(FileOf).ToList();
        var exists = Directory.Exists(path);
        var uncommitted = exists ? git.Text(path, GitCommands.Status, GitCommands.Options.Porcelain).Split('\n', StringSplitOptions.RemoveEmptyEntries).Length : 0;
        var from = after ?? git.Text(repo, GitCommands.MergeBase, into, branch);
        var head = git.Text(repo, GitCommands.RevParse, branch);
        var behind = int.Parse(git.Text(repo, GitCommands.RevList, Count, branch + GitCommands.Range + into), CultureInfo.InvariantCulture);
        var remote = RemoteOf(repo, into);
        int? ahead = remote is null ? null : int.Parse(git.Text(repo, GitCommands.RevList, Count, remote + GitCommands.Range + into), CultureInfo.InvariantCulture);
        return new WorkInfo(branch, into, from, head, commits, files, uncommitted, commits > 0 ? Conflicts(repo, into, branch) : [], exists,
            remote is not null, behind, ahead);
    }

    /// <summary>
    /// A remote's copy of the branch, or null: with one, pushing a branch made from it publishes only what's new, and
    /// the merged card says how far ahead of it the branch is.
    /// </summary>
    private string? RemoteOf(string repo, string branch) =>
        git.Text(repo, ForEachRef, RefName, RemotesPrefix).Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(r => r.TrimEnd('\r'))
            .FirstOrDefault(r => r.EndsWith('/' + branch, StringComparison.Ordinal) && r.Count(c => c == '/') == RemoteRefSlashes + branch.Count(c => c == '/'));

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
        var there = git.Text(repo, Diff, GitCommands.NameOnly, AddedOnly, into + SinceParting + branch).Split('\n', StringSplitOptions.RemoveEmptyEntries)
            .Select(p => p.TrimEnd('\r')).Where(p => File.Exists(Path.Combine(repo, p))).ToList();
        if (there.Count == 0)
        {
            return null;
        }
        var tracked = git.Text(repo, [GitCommands.ListFiles, GitCommands.Options.Paths, .. there]).Split('\n').Select(p => p.TrimEnd('\r')).ToHashSet(StringComparer.Ordinal);
        return there.FirstOrDefault(p => !tracked.Contains(p));
    }

    /// <summary>A commit's full or short id: nothing else reaches git as one.</summary>
    [System.Text.RegularExpressions.GeneratedRegex("^[0-9a-f]{7,64}$")]
    private static partial System.Text.RegularExpressions.Regex CommitId();
}
