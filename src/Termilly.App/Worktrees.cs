using System.IO;
using System.IO.Enumeration;
using System.Text.RegularExpressions;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>A worktree made for an agent: where it is, its branch, and the repository it came from.</summary>
internal sealed record WorktreeInfo(string Repo, string Path, string Branch, int Copied);

/// <summary>Whether a worktree can go: merged into the branch it came from, and whether it has uncommitted work.</summary>
internal sealed record WorktreeStatus(string Branch, string Base, bool Merged, int Changes, bool Exists);

/// <summary>
/// An agent's worktree: a branch and a git worktree next to the repository (repo.worktrees\branch), with the
/// files listed in .worktreeinclude copied in (.env and other untracked files the work needs), and cleanup once
/// it's merged or abandoned. Everything runs through git itself.
/// </summary>
internal sealed partial class Worktrees(LocalGit git)
{
    /// <summary>status also lists ignored files; ignored folders as one line each, not their files.</summary>
    internal const string IgnoredToo = "--ignored";
    private const string IgnoredMark = "!! ";
    private const string MergeHead = "MERGE_HEAD";
    /// <summary>The folder next to the repository the worktrees go in: "repo.worktrees".</summary>
    private const string WorktreesSuffix = ".worktrees";
    /// <summary>The end git reserves for its lock files: not part of a branch name.</summary>
    private const string LockSuffix = ".lock";
    private const string RemoveWorktree = "remove";
    private const string MoveBranch = "-m";
    private const string ParentFolder = "..";
    /// <summary>What parts a path here: git and .worktreeinclude write "/", which Windows reads as "\".</summary>
    private static readonly char Separator = System.IO.Path.DirectorySeparatorChar;
    /// <summary>What to copy into a new worktree, in the repository's root.</summary>
    private const string IncludeList = ".worktreeinclude";

    /// <summary>A branch name git accepts, from what was typed: spaces become dashes, odd characters go.</summary>
    public static string BranchName(string typed)
    {
        var name = BranchJunk().Replace(typed.Trim().Replace(' ', '-'), "");
        name = Regex.Replace(name, "-{2,}|/{2,}|\\.{2,}", m => m.Value[..1]).Trim('-', '/', '.');
        return name.EndsWith(LockSuffix, StringComparison.Ordinal) ? name[..^LockSuffix.Length] : name;
    }

    [GeneratedRegex(@"[^\w./-]")]
    private static partial Regex BranchJunk();

    /// <summary>Where a branch's worktree goes: next to the repository, in "repo.worktrees\feature-x".</summary>
    /// <summary>
    /// Whether a folder is still a worktree: its top has git's .git entry (a file in a worktree). A worktree removed
    /// while a terminal was in it leaves its folder behind, empty, on Windows.
    /// </summary>
    public static bool IsWorktree(string folder) =>
        File.Exists(Path.Combine(folder, GitCommands.DotGit)) || Directory.Exists(Path.Combine(folder, GitCommands.DotGit));

    /// <summary>Whether a folder has anything in it; one gone or unreadable counts as having something (it isn't touched).</summary>
    public static bool HasAnything(string folder)
    {
        try
        {
            return Directory.EnumerateFileSystemEntries(folder).Any();
        }
        catch (DirectoryNotFoundException)
        {
            return false;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return true;
        }
    }

    /// <summary>
    /// Whether a worktree holds files that are someone's, so removing or resetting it would lose them: changed or
    /// untracked files, and ignored single files (a .env). A whole ignored folder (bin/, node_modules/) is build
    /// output and doesn't count, or no folder a check ran in could ever go.
    /// </summary>
    public static bool HasSomeonesFiles(LocalGit git, string folder) =>
        git.Text(folder, GitCommands.Status, GitCommands.Options.Porcelain, IgnoredToo).Split('\n', StringSplitOptions.RemoveEmptyEntries)
            .Select(l => l.TrimEnd('\r')).Any(l => !IsIgnoredFolder(l));

    /// <summary>Whether a folder is in the middle of a merge (git keeps MERGE_HEAD until it's finished or aborted).</summary>
    public static bool InMerge(LocalGit git, string folder)
    {
        try
        {
            git.Text(folder, GitCommands.RevParse, GitCommands.Options.Quiet, GitCommands.Verify, MergeHead);
            return true;
        }
        catch (IOException)
        {
            return false;
        }
    }

    /// <summary>status --porcelain's line for an ignored folder: "!! bin/" (quoted when the path has spaces).</summary>
    private static bool IsIgnoredFolder(string line) => line.StartsWith(IgnoredMark, StringComparison.Ordinal) && line.TrimEnd('"').EndsWith('/');

    public static string PathFor(string repoRoot, string branch)
    {
        var root = repoRoot.TrimEnd('\\', '/');
        return System.IO.Path.Combine(System.IO.Path.GetDirectoryName(root) ?? root, System.IO.Path.GetFileName(root) + WorktreesSuffix, branch.Replace('/', '-'));
    }

    /// <summary>
    /// Creates the branch (from what the repository has checked out) and its worktree, and copies the included files, and
    /// those not committed in <paramref name="changesFrom"/> when one is given. When these can't be copied, the worktree goes again.
    /// </summary>
    public WorktreeInfo Create(string folder, string typedBranch, string? start = null, string? changesFrom = null)
    {
        var made = CreateFrom(folder, typedBranch, start);
        if (string.IsNullOrEmpty(changesFrom))
        {
            return made;
        }
        try
        {
            UncommittedFiles.Copy(git, changesFrom, made.Path);
            return made;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            Remove(made.Repo, made.Path, made.Branch, deleteBranch: true, force: true);
            throw new IOException($"The uncommitted files couldn't be copied: {e.Message}", e);
        }
    }

    private WorktreeInfo CreateFrom(string folder, string typedBranch, string? start)
    {
        var repo = git.Text(folder, GitCommands.RevParse, GitCommands.Options.ShowTopLevel).Replace('/', Separator);
        var branch = BranchName(typedBranch);
        if (branch.Length == 0)
        {
            throw new IOException("That isn't a usable branch name.");
        }
        var path = PathFor(repo, branch);
        if (Directory.Exists(path))
        {
            throw new IOException($"{path} already exists.");
        }
        var arguments = new List<string> { GitCommands.Worktree, GitCommands.Add, GitCommands.Options.NewBranch, branch, path };
        if (!string.IsNullOrWhiteSpace(start))
        {
            arguments.Add(git.Text(repo, GitCommands.RevParse, GitCommands.Verify, GitCommands.Options.EndOfOptions, BranchRef(git, repo, start.Trim()) + "^{commit}"));
        }
        git.Text(repo, [.. arguments]);
        var copied = CopyIncluded(repo, path);
        return new WorktreeInfo(repo, path, branch, copied);
    }

    /// <summary>
    /// Copies what .worktreeinclude lists (one path or wildcard pattern per line, relative to the repository; #
    /// comments) into the worktree, keeping folders. Files git tracks are already there and are left alone.
    /// </summary>
    public static int CopyIncluded(string repo, string worktree)
    {
        var list = System.IO.Path.Combine(repo, IncludeList);
        if (!File.Exists(list))
        {
            return 0;
        }
        var copied = 0;
        foreach (var relative in IncludedFiles(repo, File.ReadAllLines(list)))
        {
            var target = System.IO.Path.Combine(worktree, relative);
            if (File.Exists(target))
            {
                continue;
            }
            Directory.CreateDirectory(System.IO.Path.GetDirectoryName(target)!);
            File.Copy(System.IO.Path.Combine(repo, relative), target);
            copied++;
        }
        return copied;
    }

    /// <summary>The repository-relative files the patterns match (a folder means everything in it). .git is never included.</summary>
    public static IEnumerable<string> IncludedFiles(string repo, IEnumerable<string> patterns)
    {
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var raw in patterns)
        {
            // Written with either slash, read as this system's: a backslash is no separator on Linux and macOS.
            var pattern = raw.Trim().Replace('/', Separator).Replace('\\', Separator).TrimStart(Separator);
            if (pattern.Length == 0 || pattern.StartsWith('#') || pattern.Split(Separator).Contains(ParentFolder))
            {
                continue;
            }
            var full = System.IO.Path.Combine(repo, pattern.TrimEnd(Separator));
            IEnumerable<string> files;
            if (File.Exists(full))
            {
                files = [full];
            }
            else if (Directory.Exists(full))
            {
                files = Directory.EnumerateFiles(full, "*", SearchOption.AllDirectories);
            }
            else
            {
                // A wildcard: matched against every file's repository-relative path ("*.env" also matches in subfolders).
                // Matched with forward slashes: a backslash escapes the next character in these expressions.
                var expression = pattern.Replace('\\', '/');
                files = Directory.EnumerateFiles(repo, "*", SearchOption.AllDirectories).Where(f =>
                {
                    var rel = System.IO.Path.GetRelativePath(repo, f).Replace('\\', '/');
                    return FileSystemName.MatchesSimpleExpression(expression, rel) ||
                           (!expression.Contains('/') && FileSystemName.MatchesSimpleExpression(expression, System.IO.Path.GetFileName(f)));
                });
            }
            foreach (var file in files)
            {
                var rel = System.IO.Path.GetRelativePath(repo, file);
                if (!rel.Split(Separator).Contains(GitCommands.DotGit) && seen.Add(rel))
                {
                    yield return rel;
                }
            }
        }
    }

    /// <summary>
    /// Gives a worktree's branch another name (its folder keeps the one it has), and says the name git got. One pushed
    /// already keeps its name: origin, and a pull request there, know it by that.
    /// </summary>
    public string Rename(string repo, string branch, string typed)
    {
        var name = BranchName(typed);
        if (name.Length == 0)
        {
            throw new IOException("That isn't a usable branch name.");
        }
        if (git.Result(repo, GitCommands.RevParse, GitCommands.Verify, GitCommands.QuietLong, $"{GitCommands.Refs.RemotesPrefix}{GitCommands.Origin}/{branch}").Succeeded)
        {
            throw new IOException("The branch was pushed, so it keeps its name.");
        }
        git.Text(repo, GitCommands.Branch, MoveBranch, GitCommands.Options.EndOfOptions, branch, name);
        return name;
    }

    /// <summary>
    /// The branch a worktree's work is held against: the one named (<paramref name="into"/>, what its workspace starts
    /// worktrees from), else the one the repository's folder is on.
    /// </summary>
    public static string BaseOf(LocalGit git, string repo, string? into) =>
        string.IsNullOrWhiteSpace(into) ? git.Text(repo, GitCommands.RevParse, GitCommands.Options.AbbrevRef, GitCommands.Head) : BranchRef(git, repo, into.Trim());

    /// <summary>
    /// A branch as git finds it here: by its name when the repository has it, else the copy of origin's ("origin/develop":
    /// a fresh clone has only the branch it checked out as its own).
    /// </summary>
    public static string BranchRef(LocalGit git, string repo, string branch)
    {
        bool Has(string reference) => git.Result(repo, GitCommands.RevParse, GitCommands.Verify, GitCommands.QuietLong, reference).Succeeded;
        var remote = GitCommands.Origin + "/" + branch;
        return !Has(GitCommands.Refs.HeadsPrefix + branch) && Has(GitCommands.Refs.RemotesPrefix + remote) ? remote : branch;
    }

    /// <summary>The worktree's branch, whether it's merged into its base (<see cref="BaseOf"/>), and uncommitted changes.</summary>
    public WorktreeStatus Status(string repo, string path, string branch, string? into = null)
    {
        var baseBranch = BaseOf(git, repo, into);
        var merged = git.Text(repo, GitCommands.Branch, "--merged", baseBranch, "--format=%(refname:short)")
            .Split('\n').Select(l => l.Trim()).Contains(branch);
        if (!Directory.Exists(path))
        {
            return new WorktreeStatus(branch, baseBranch, merged, 0, false);
        }
        var changes = WorktreeCopies.CountOthers(git, path, repo);
        return new WorktreeStatus(branch, baseBranch, merged, changes, true);
    }

    /// <summary>
    /// Removes the worktree (force: even with uncommitted changes) and, when asked, its branch. Files that only came along
    /// and are the same as the repository's own aren't changes (<see cref="WorktreeCopies"/>).
    /// </summary>
    public void Remove(string repo, string path, string branch, bool deleteBranch, bool force, bool branchMerged = false)
    {
        if (Directory.Exists(path))
        {
            if (!force)
            {
                WorktreeCopies.Clear(git, path, repo);
            }
            git.Text(repo, force ? [GitCommands.Worktree, RemoveWorktree, GitCommands.Options.Force, path] : [GitCommands.Worktree, RemoveWorktree, path]);
        }
        else
        {
            git.Text(repo, GitCommands.Worktree, "prune");
        }
        if (deleteBranch)
        {
            // A branch the done card merged went in whole, also when squashed or rebased, which git doesn't count as merged.
            git.Text(repo, GitCommands.Branch, force || branchMerged ? "-D" : "-d", branch);
        }
        RemoveEmptyParent(path);
    }

    /// <summary>The last worktree out takes "repo.worktrees" with it: the folder a worktree was in, when it's left empty.</summary>
    public static void RemoveEmptyParent(string worktree)
    {
        var parent = System.IO.Path.GetDirectoryName(worktree.TrimEnd('\\', '/'));
        if (parent is not null && parent.EndsWith(WorktreesSuffix, StringComparison.OrdinalIgnoreCase) &&
            Directory.Exists(parent) && !Directory.EnumerateFileSystemEntries(parent).Any())
        {
            Directory.Delete(parent);
        }
    }
}
