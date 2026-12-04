using System.IO;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Teams;

/// <summary>What a change between two commits did to files, from git diff.</summary>
internal static class TeamDiff
{
    internal const string Diff = "diff";
    private const string Numstat = "--numstat";
    /// <summary>from...to: since <c>to</c> left <c>from</c>, so what <c>from</c> did meanwhile doesn't count.</summary>
    internal const string SinceFork = "...";

    public static ChangeCount Count(LocalGit git, string folder, string from, string to) =>
        ChangeCount.FromNumstat(git.Text(folder, Diff, Numstat, from + SinceFork + to, GitCommands.Options.Paths));
}

/// <summary>
/// Finish the run with git and GitHub: the team branch merged into yours in your folder (a merge commit, nothing
/// pushed) and undone while it's still there; the summary committed on the team branch; a pull request opened.
/// </summary>
internal sealed class TeamFinishGit(LocalGit git, IProcessRunner runner, LocalGitRunner gitRunner, IGitHub github) : ITeamFinish
{
    /// <summary>merge-tree's answer when the branches conflict; git failing (a branch missing) gives it too, but writes no tree.</summary>
    private const int Conflicts = 1;
    /// <summary>The merge's first parent: your branch as it was.</summary>
    private const string FirstParent = "^1";
    private const string MergeTree = "merge-tree";
    private const string WriteTree = "--write-tree";
    private const string NoMessages = "--no-messages";
    private const string NoFastForward = "--no-ff";
    private const string Message = "-m";
    private const string Abort = "--abort";
    /// <summary>Back to before the merge, keeping changes you made since that the merge didn't touch.</summary>
    private const string Keep = "--keep";
    private const string Contains = "--contains";
    private const string Commit = "commit";
    private const string AddedOnly = "--diff-filter=A";
    private const string TrackedOnly = "--untracked-files=no";
    /// <summary>A porcelain status line's column for the index; a space when nothing is added there.</summary>
    private const int IndexColumn = 0;
    /// <summary>The working tree's column: "A" there is a file added with git add -N, which stops a merge too.</summary>
    private const int FolderColumn = 1;
    /// <summary>Where a porcelain status line's path starts, after both columns and a space.</summary>
    private const int PathStart = 3;
    /// <summary>The number a summary file saved beside one already there starts from: "run-2.md".</summary>
    private const int FirstCopy = 2;
    private const string CantTell = "git couldn't tell whether it merges: ";
    private const string MergeBase = "merge-base";
    private const string IsAncestor = "--is-ancestor";

    public ChangeCount Changes(string folder, string from, string to) => TeamDiff.Count(git, folder, from, to);

    public MergeCheck CanMerge(string repo, string baseBranch, string teamBranch)
    {
        try
        {
            if (CantMergeHere(repo, baseBranch, teamBranch) is { } why)
            {
                return new MergeCheck(false, why);
            }
        }
        catch (IOException e)
        {
            return new MergeCheck(false, $"{CantTell}{e.Message}");
        }
        var tried = runner.Run(new ProcessRequest(GitCommands.Program, [MergeTree, WriteTree, GitCommands.NameOnly, NoMessages, baseBranch, teamBranch]) { WorkingDirectory = repo });
        return tried.ExitCode switch
        {
            0 => new MergeCheck(true, ""),
            Conflicts when tried.Text.Length > 0 => new MergeCheck(false, $"It conflicts with {baseBranch}: resolve the conflicts, or open a pull request.", ConflictedFiles(tried.Text)),
            _ => new MergeCheck(false, $"{CantTell}{GitFailure.Reason(tried) ?? tried.ExitCode.ToString(System.Globalization.CultureInfo.InvariantCulture)}"),
        };
    }

    public MergeResult Merge(string repo, string baseBranch, string teamBranch, string message)
    {
        if (CantMergeHere(repo, baseBranch, teamBranch) is { } why)
        {
            throw new TeamRuleException(why);
        }
        var before = Head(repo);
        try
        {
            git.Text(repo, GitCommands.Merge, NoFastForward, Message, message, teamBranch);
        }
        catch (IOException)
        {
            if (Worktrees.InMerge(git, repo))
            {
                TryAbort(repo); // only the merge this started: one of yours was refused before it
            }
            throw;
        }
        var merged = Head(repo);
        if (merged != before && git.Text(repo, GitCommands.RevParse, merged + FirstParent) != before)
        {
            throw new IOException($"{baseBranch} moved while it merged: check it by hand.");
        }
        return new MergeResult(baseBranch, before, merged);
    }

    /// <summary>merge-tree --name-only's answer: the tree, then the files that conflict, one a line, until an empty line.</summary>
    private static List<string> ConflictedFiles(string text) =>
        [.. text.Split('\n').Skip(1).Select(l => l.TrimEnd('\r')).TakeWhile(l => l.Length > 0).Distinct()];

    public TeamMergeStarted StartMerge(string landing, string baseBranch, string teamBranch, string message)
    {
        if (git.Text(landing, GitCommands.Branch, GitCommands.Options.ShowCurrent).Trim() != teamBranch)
        {
            throw new TeamRuleException($"{landing} doesn't have {teamBranch} checked out: switch back to it first.");
        }
        if (Worktrees.InMerge(git, landing))
        {
            throw new TeamRuleException($"{landing} is in the middle of a merge already: settle it in the Git window, or abort it there.");
        }
        if (HasChanges(landing))
        {
            throw new TeamRuleException($"{landing} has changes that aren't committed: commit or remove them first.");
        }
        var before = Head(landing);
        try
        {
            git.Text(landing, GitCommands.Merge, NoFastForward, Message, message, baseBranch);
            return new TeamMergeStarted(before, Conflicts: false);
        }
        catch (IOException) when (Worktrees.InMerge(git, landing))
        {
            return new TeamMergeStarted(before, Conflicts: true); // stopped on its conflicts: the Git window settles them
        }
    }

    public string? MergeCommitted(string landing, string before, string baseBranch)
    {
        if (Worktrees.InMerge(git, landing))
        {
            return null;
        }
        var head = Head(landing);
        if (head == before || git.Text(landing, GitCommands.RevParse, head + FirstParent) != before)
        {
            return null;
        }
        var has = runner.Run(new ProcessRequest(GitCommands.Program, [MergeBase, IsAncestor, baseBranch, head]) { WorkingDirectory = landing });
        return has.ExitCode == 0 ? head : null;
    }

    public void UndoMergeCommit(string landing, string before, string commit)
    {
        if (Head(landing) != commit)
        {
            throw new TeamRuleException("The team branch moved on since the merge commit: undo it yourself.");
        }
        git.Text(landing, GitCommands.Reset, Keep, before);
    }

    public void UndoMerge(string repo, MergeResult merge)
    {
        if (NotCheckedOut(repo, merge.Branch) is { } why)
        {
            throw new TeamRuleException(why);
        }
        if (Head(repo) != merge.Commit)
        {
            throw new TeamRuleException("Your branch moved on since the merge: undo it yourself.");
        }
        if (git.Text(repo, GitCommands.Branch, GitCommands.Recursive, Contains, merge.Commit).Length > 0)
        {
            throw new TeamRuleException("The merge is pushed: undo it with git revert.");
        }
        git.Text(repo, GitCommands.Reset, Keep, merge.Before);
    }

    public string SaveFile(string worktree, string path, string text, string message)
    {
        var free = FreePath(worktree, path);
        var full = Full(worktree, free);
        Directory.CreateDirectory(Path.GetDirectoryName(full)!);
        // CreateNew: if a file got there meanwhile, this fails instead of writing over it.
        using (var file = new FileStream(full, FileMode.CreateNew, FileAccess.Write))
        using (var writer = new StreamWriter(file))
        {
            writer.Write(text);
        }
        git.Text(worktree, GitCommands.Add, GitCommands.Options.Paths, free);
        git.Text(worktree, Commit, Message, message, GitCommands.Options.Paths, free);
        return free;
    }

    /// <summary>The path, or "name-2.md" (and on) beside it when something is there already.</summary>
    private static string FreePath(string worktree, string path)
    {
        var extension = Path.GetExtension(path);
        var stem = path[..^extension.Length];
        var free = path;
        for (var n = FirstCopy; File.Exists(Full(worktree, free)) || Directory.Exists(Full(worktree, free)); n++)
        {
            free = $"{stem}-{n}{extension}";
        }
        return free;
    }

    private static string Full(string worktree, string path) => Path.Combine(worktree, path.Replace('/', Path.DirectorySeparatorChar));

    public PullRequestMade PullRequest(string worktree, string baseBranch, string title, string body)
    {
        var branch = git.Text(worktree, GitCommands.RevParse, GitCommands.Options.AbbrevRef, GitCommands.Head);
        GitWrites.Push(worktree, gitRunner);
        var made = github.PrCreate(worktree, new FromPage.GitHubPrCreate(Root: worktree, Base: baseBranch, Head: branch, Title: title, Body: body));
        return new PullRequestMade(made.Number, made.Url);
    }

    /// <remarks>A folder left behind that isn't a worktree any more counts when anything is in it: git can't say what.</remarks>
    public bool HasChanges(string folder) => Worktrees.IsWorktree(folder)
        ? Worktrees.HasSomeonesFiles(git, folder)
        : Worktrees.HasAnything(folder);

    /// <summary>
    /// Why the merge can't go into your folder now: another branch checked out, a merge of yours under way, changes added
    /// to git but not committed, or a file the team added that your folder has as an ignored file (git would write over
    /// it without asking).
    /// </summary>
    private string? CantMergeHere(string repo, string baseBranch, string teamBranch) =>
        NotCheckedOut(repo, baseBranch)
        ?? (Worktrees.InMerge(git, repo) ? "Your folder is in the middle of a merge: finish it or abort it first." : null)
        ?? (AddedNotCommitted(repo) is { } added ? $"Your folder has changes added to git that aren't committed ({added}): commit or stash them to merge." : null)
        ?? (WouldOverwrite(repo, baseBranch, teamBranch) is { } file ? $"The team added {file}, and your folder has its own {file}, which git ignores: move yours away to merge, or open a pull request." : null);

    /// <summary>
    /// The first file added to git in your folder but not committed, if one is: git refuses to merge with anything added
    /// ("not uptodate. Cannot merge"). Files changed but not added don't stop it, so they don't count.
    /// </summary>
    private string? AddedNotCommitted(string repo) =>
        git.Text(repo, GitCommands.Status, GitCommands.Options.Porcelain, TrackedOnly)
            .Split('\n', StringSplitOptions.RemoveEmptyEntries)
            .Where(l => l.Length > PathStart && (l[IndexColumn] != ' ' || l[FolderColumn] == 'A'))
            .Select(l => l[PathStart..].TrimEnd('\r'))
            .FirstOrDefault();

    /// <summary>The first file the team branch adds that's already in your folder (untracked or ignored), if one is.</summary>
    private string? WouldOverwrite(string repo, string baseBranch, string teamBranch) =>
        git.Text(repo, TeamDiff.Diff, GitCommands.NameOnly, AddedOnly, baseBranch + TeamDiff.SinceFork + teamBranch, GitCommands.Options.Paths)
            .Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .FirstOrDefault(f => File.Exists(Full(repo, f)));

    /// <summary>Why your branch can't take the merge here: your folder has another branch checked out. Null when it can.</summary>
    private string? NotCheckedOut(string repo, string baseBranch)
    {
        var current = git.Text(repo, GitCommands.RevParse, GitCommands.Options.AbbrevRef, GitCommands.Head);
        return current == baseBranch ? null : $"Your folder has {current} checked out, not {baseBranch}. Check out {baseBranch} there to merge, or open a pull request.";
    }

    private string Head(string folder) => git.Text(folder, GitCommands.RevParse, GitCommands.Head);

    private void TryAbort(string repo)
    {
        try
        {
            git.Text(repo, GitCommands.Merge, Abort);
        }
        catch (IOException)
        {
            // nothing to abort: the merge refused before it started (local changes in its way)
        }
    }
}
