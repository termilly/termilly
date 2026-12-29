using System.Collections.Concurrent;
using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>
/// A repository's state for the status bars: branch, changed files, ahead and behind its upstream, last commit, and
/// whether its folder is a linked worktree of another one (git worktree add). Changed counts them all, Untracked and
/// Conflicted those of them that git doesn't know yet or couldn't merge; a folder it doesn't know counts once, in NewFolders.
/// Pending: only the branch is known yet (<see cref="GitStatus.FirstLook"/>), nothing is counted.
/// </summary>
internal sealed record GitState(string Root, string? Branch, bool Detached, int Changed, int Ahead, int Behind, string? Upstream, string? LastCommit,
    bool Worktree = false, int Untracked = 0, int NewFolders = 0, int Conflicted = 0, bool Pending = false);

/// <summary>A folder the sidebar shows and the repository it's in (null when it isn't in one).</summary>
internal sealed record GitFolderState(string Folder, GitState? State);

/// <summary>
/// Project status in the sidebar (js/gitstatus.js): what <c>git status --porcelain=v2 --branch</c> says about the
/// repository a folder is in. Cached per repository for a few seconds, so many terminals in one repo cost one
/// git run, and only folders the page asks about (visible workspaces) are looked at.
/// </summary>
internal sealed class GitStatus(LocalGit git)
{
    /// <summary>The most folders the sidebar asks about at once.</summary>
    public const int MaxFolders = 40;

    /// <summary>How many repositories git looks at at once: a slow one holds up no other, and the disk isn't flooded.</summary>
    private const int AtOnce = 4;

    private static readonly TimeSpan Fresh = TimeSpan.FromSeconds(4);
    private static readonly string[] StatusCommand =
        [GitCommands.Options.NoOptionalLocks, GitCommands.Status, GitCommands.Options.PorcelainV2, GitCommands.Options.WithBranch, "--untracked-files=normal"];
    private static readonly string[] LastCommitCommand = [GitCommands.Log, "-1", "--format=%h %s"];
    private readonly ConcurrentDictionary<string, (DateTime At, GitState? State)> _cache = new(OperatingSystem.IsWindows() ? StringComparer.OrdinalIgnoreCase : StringComparer.Ordinal);

    /// <summary>The repository root a folder is in (where .git is), or null outside a repository.</summary>
    public static string? RootOf(string? folder)
    {
        if (string.IsNullOrWhiteSpace(folder))
        {
            return null;
        }
        try
        {
            for (var dir = new DirectoryInfo(folder); dir is not null; dir = dir.Parent)
            {
                var dotGit = Path.Combine(dir.FullName, GitCommands.DotGit);
                if (Directory.Exists(dotGit) || File.Exists(dotGit))
                {
                    return dir.FullName;
                }
            }
        }
        catch (Exception e) when (Storage.IsFileError(e) || e is ArgumentException or System.Security.SecurityException)
        {
            // An odd path: no repository.
        }
        return null;
    }

    /// <summary>In a linked worktree .git is a file pointing into the repository's .git/worktrees (a submodule's points into modules).</summary>
    private const string WorktreesFolder = "/worktrees/";

    /// <summary>Whether a repository root is a linked worktree of another repository.</summary>
    public static bool IsWorktree(string root)
    {
        try
        {
            var dotGit = Path.Combine(root, GitCommands.DotGit);
            return File.Exists(dotGit) && File.ReadAllText(dotGit).Replace('\\', '/').Contains(WorktreesFolder, StringComparison.Ordinal);
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            return false; // unreadable: said to be a repository of its own
        }
    }

    /// <summary>The state of the repository a folder is in (cached a few seconds unless <paramref name="force"/>), or null.</summary>
    public GitState? Of(string? folder, bool force = false)
    {
        if (RootOf(folder) is not { } root)
        {
            return null;
        }
        return ForRoot(root, force);
    }

    /// <summary>
    /// The branches of the repositories not looked at before, read from their files: there at once, while git counts
    /// their changes (<see cref="ForFolders"/>). A folder in no repository, or whose branch can't be read, is left out.
    /// </summary>
    public List<GitFolderState> FirstLook(IEnumerable<string> folders) =>
        [.. WithRoots(folders).Where(f => f.Root is not null && !_cache.ContainsKey(f.Root))
            .Select(f => new GitFolderState(f.Folder, BranchOnly(f.Root!))).Where(f => f.State is not null)];

    private static GitState? BranchOnly(string root)
    {
        if (GitBranch.Of(root) is not { } branch)
        {
            return null;
        }
        var detached = branch.StartsWith(GitBranch.DetachedMark, StringComparison.Ordinal);
        return new GitState(root, detached ? null : branch, detached, 0, 0, 0, null, null, IsWorktree(root), Pending: true);
    }

    private List<(string Folder, string? Root)> WithRoots(IEnumerable<string> folders) =>
        [.. folders.Distinct(_cache.Comparer).Take(MaxFolders).Select(folder => (folder, RootOf(folder)))];

    // Even a forced refresh only needs one pair of git commands per worktree.
    public List<GitFolderState> ForFolders(IEnumerable<string> folders, bool force)
    {
        var asked = WithRoots(folders);
        var states = asked.Select(f => f.Root).OfType<string>().Distinct(_cache.Comparer)
            .AsParallel().WithDegreeOfParallelism(AtOnce).Select(root => (root, State: ForRoot(root, force)))
            .ToDictionary(r => r.root, r => r.State, _cache.Comparer);
        return [.. asked.Select(f => new GitFolderState(f.Folder, f.Root is null ? null : states[f.Root]))];
    }

    private GitState? ForRoot(string root, bool force)
    {
        if (!force && _cache.TryGetValue(root, out var cached) && DateTime.UtcNow - cached.At < Fresh)
        {
            return cached.State;
        }
        GitState? state;
        try
        {
            var porcelain = git.Text(root, StatusCommand);
            string? last = null;
            try
            {
                last = git.Text(root, LastCommitCommand);
            }
            catch (IOException)
            {
                // A repository without commits yet.
            }
            state = Parse(root, porcelain, last) with { Worktree = IsWorktree(root) };
        }
        catch (IOException)
        {
            state = null; // git missing, or the folder isn't readable
        }
        var now = DateTime.UtcNow;
        if (_cache.Count >= MaxFolders * 2)
        {
            // Only remove the sampled value: a concurrent lookup may have refreshed it.
            foreach (var entry in _cache)
            {
                if (now - entry.Value.At >= Fresh)
                {
                    _cache.TryRemove(entry);
                }
            }
        }
        _cache[root] = (now, state);
        return state;
    }

    /// <summary>Reads <c>git status --porcelain=v2 --branch</c> output.</summary>
    public static GitState Parse(string root, string porcelain, string? lastCommit)
    {
        var header = new GitOutput.StatusHeader();
        var (changed, untracked, newFolders, conflicted) = (0, 0, 0, 0);
        foreach (var raw in porcelain.Split('\n'))
        {
            var line = raw.TrimEnd('\r');
            if (!header.Read(line) && GitOutput.IsFileEntry(line))
            {
                changed++;
                untracked += GitOutput.IsUntracked(line) && !GitOutput.IsFolder(line) ? 1 : 0;
                newFolders += GitOutput.IsUntracked(line) && GitOutput.IsFolder(line) ? 1 : 0;
                conflicted += GitOutput.IsConflict(line) ? 1 : 0;
            }
        }
        return new GitState(root, header.ShownBranch, header.Detached, changed, header.Ahead, header.Behind, header.Upstream,
            string.IsNullOrWhiteSpace(lastCommit) ? null : lastCommit, Untracked: untracked, NewFolders: newFolders, Conflicted: conflicted);
    }
}
