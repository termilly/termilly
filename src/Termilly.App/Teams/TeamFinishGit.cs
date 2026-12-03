using System.IO;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Teams;

/// <summary>What a change between two commits did to files, from git diff.</summary>
internal static class TeamDiff
{
    private const string Diff = "diff";
    private const string Numstat = "--numstat";
    /// <summary>from...to: since <c>to</c> left <c>from</c>, so what <c>from</c> did meanwhile doesn't count.</summary>
    private const string SinceFork = "...";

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
    private const string MergeHead = "MERGE_HEAD";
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

    public ChangeCount Changes(string folder, string from, string to) => TeamDiff.Count(git, folder, from, to);

    public MergeCheck CanMerge(string repo, string baseBranch, string teamBranch)
    {
        if (CantMergeHere(repo, baseBranch) is { } why)
        {
            return new MergeCheck(false, why);
        }
        var tried = runner.Run(new ProcessRequest(GitCommands.Program, [MergeTree, WriteTree, GitCommands.NameOnly, NoMessages, baseBranch, teamBranch]) { WorkingDirectory = repo });
        return tried.ExitCode switch
        {
            0 => new MergeCheck(true, ""),
            Conflicts when tried.Text.Length > 0 => new MergeCheck(false, $"It conflicts with {baseBranch}: open a pull request, or merge it yourself."),
            _ => new MergeCheck(false, $"git couldn't tell whether it merges: {tried.FirstErrorLine ?? tried.ExitCode.ToString(System.Globalization.CultureInfo.InvariantCulture)}"),
        };
    }

    public MergeResult Merge(string repo, string baseBranch, string teamBranch, string message)
    {
        if (CantMergeHere(repo, baseBranch) is { } why)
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
            if (InMerge(repo))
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
        var full = Path.Combine(worktree, path.Replace('/', Path.DirectorySeparatorChar));
        Directory.CreateDirectory(Path.GetDirectoryName(full)!);
        File.WriteAllText(full, text);
        git.Text(worktree, GitCommands.Add, GitCommands.Options.Paths, path);
        git.Text(worktree, Commit, Message, message, GitCommands.Options.Paths, path);
        return Head(worktree);
    }

    public PullRequestMade PullRequest(string worktree, string baseBranch, string title, string body)
    {
        var branch = git.Text(worktree, GitCommands.RevParse, GitCommands.Options.AbbrevRef, GitCommands.Head);
        GitWrites.Push(worktree, gitRunner);
        var made = github.PrCreate(worktree, new FromPage.GitHubPrCreate(Root: worktree, Base: baseBranch, Head: branch, Title: title, Body: body));
        return new PullRequestMade(made.Number, made.Url);
    }

    /// <remarks>A folder left behind that isn't a worktree any more counts when anything is in it: git can't say what.</remarks>
    public bool HasChanges(string folder) => Worktrees.IsWorktree(folder)
        ? git.Text(folder, GitCommands.Status, GitCommands.Options.Porcelain).Length > 0
        : Worktrees.HasAnything(folder);

    /// <summary>Why the merge can't go into your folder now: another branch checked out, or a merge of yours under way.</summary>
    private string? CantMergeHere(string repo, string baseBranch) =>
        NotCheckedOut(repo, baseBranch) ?? (InMerge(repo) ? "Your folder is in the middle of a merge: finish it or abort it first." : null);

    private bool InMerge(string repo)
    {
        try
        {
            git.Text(repo, GitCommands.RevParse, GitCommands.Options.Quiet, GitCommands.Verify, MergeHead);
            return true;
        }
        catch (IOException)
        {
            return false;
        }
    }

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
