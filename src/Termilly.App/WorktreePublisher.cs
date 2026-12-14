using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>
/// A pull request from the done card when the branch the agent started from isn't on origin (research/mockups/
/// worktrees-finish, 4 P2): pushing the agent's branch would publish that branch's commits too, so only the agent's own
/// commits are put onto origin's copy of the target, in a worktree made for it, and pushed under the agent's branch
/// name. The agent's branch and folder stay as they are.
/// </summary>
internal sealed class WorktreePublisher(LocalGit git, LocalGitRunner runner, WorktreeMerger merger)
{
    private const string Fetch = "fetch";
    private const string Detach = "--detach";
    private const string CherryPick = "cherry-pick";
    private const string Abort = "--abort";
    private const string Reverse = "--reverse";
    private const string Merges = "--merges";
    private const string RightOnly = "--right-only";
    private const string SymmetricRange = "...";
    private const string LsRemote = "ls-remote";
    private const string SkipPicked = "--cherry-pick";
    private const string TempPrefix = "termilly-publish-";
    private static readonly TimeSpan PushTimeout = TimeSpan.FromMinutes(2);

    /// <summary>
    /// The agent's commits on <paramref name="branch"/> since <paramref name="from"/>, up to <paramref name="head"/>
    /// (what the dialog showed: a commit made since isn't pushed with them), put onto origin's <paramref name="onto"/>
    /// and pushed to origin as <paramref name="branch"/>. Nothing is pushed when they don't apply, or hold a merge.
    /// </summary>
    public void PushOnto(string repo, string branch, string from, string onto, string head)
    {
        foreach (var name in new[] { branch, from, onto })
        {
            WorktreeWork.RequireBranchName(git, repo, name);
        }
        if (!WorktreeWork.CommitId().IsMatch(head) || !git.Result(repo, GitCommands.MergeBase, GitCommands.IsAncestor, head, WorktreeWork.Heads(branch)).Succeeded)
        {
            throw new IOException($"{branch} isn't where the dialog showed it. Nothing was pushed.");
        }
        var originOnto = GitCommands.Refs.RemotesPrefix + GitCommands.Origin + "/" + onto;
        if (!git.Result(repo, GitCommands.RevParse, GitCommands.Verify, GitCommands.QuietLong, originOnto).Succeeded)
        {
            throw new IOException($"{onto} isn't on origin.");
        }
        var range = WorktreeWork.Heads(from) + GitCommands.Range + head;
        if (git.Text(repo, GitCommands.RevList, Merges, range).Length > 0)
        {
            throw new IOException($"{branch} has a merge in it, which can't go alone. Push it with {from} instead, or merge it here.");
        }
        // Pushed this way before: what origin's branch has already is left out, and the rest goes on top of it.
        var pushedBefore = OriginsCopy(repo, branch);
        if (pushedBefore is not null && !git.Result(repo, GitCommands.MergeBase, GitCommands.IsAncestor, originOnto, pushedBefore).Succeeded)
        {
            throw new IOException($"origin's {branch} went onto another branch than {onto}. Nothing was pushed.");
        }
        var commits = Lines(git.Text(repo, GitCommands.RevList, Reverse, range));
        if (pushedBefore is not null)
        {
            var notThere = Lines(git.Text(repo, GitCommands.RevList, RightOnly, SkipPicked, pushedBefore + SymmetricRange + head)).ToHashSet();
            commits = commits.Where(notThere.Contains).ToList();
        }
        if (commits.Count == 0)
        {
            throw new IOException(pushedBefore is null ? $"{branch} has no commits of its own to push." : $"origin has all of {branch}’s commits already.");
        }
        var folder = Path.Combine(Path.GetTempPath(), TempPrefix + Guid.NewGuid().ToString("N"));
        git.Text(repo, GitCommands.Worktree, GitCommands.Add, GitCommands.Options.Quiet, Detach, folder, pushedBefore ?? originOnto);
        try
        {
            Apply(folder, commits, onto);
            runner.Write(folder, [GitCommands.Push, GitCommands.Options.Paths, GitCommands.Origin, GitCommands.Head + ":" + WorktreeWork.Heads(branch)], PushTimeout);
        }
        finally
        {
            git.Result(repo, GitCommands.Worktree, GitCommands.RemoveWorktree, GitCommands.Options.Force, folder);
        }
    }

    /// <summary>origin's copy of <paramref name="branch"/>, fetched; null when origin hasn't one.</summary>
    private string? OriginsCopy(string repo, string branch)
    {
        var heads = WorktreeWork.Heads(branch);
        if (runner.Write(repo, [LsRemote, GitCommands.Origin, heads], PushTimeout).Trim().Length == 0)
        {
            return null;
        }
        var copy = GitCommands.Refs.RemotesPrefix + GitCommands.Origin + "/" + branch;
        runner.Write(repo, [Fetch, GitCommands.Origin, heads + ":" + copy], PushTimeout);
        return copy;
    }

    /// <param name="text">git's output, one commit a line</param>
    private static List<string> Lines(string text) => text.Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(c => c.TrimEnd('\r')).ToList();

    /// <summary>
    /// Pull <paramref name="branch"/> after its pull request was merged on GitHub: origin's copy fetched, then the
    /// branch brought up to it (<see cref="WorktreeMerger.FastForward"/>).
    /// </summary>
    public void PullBase(string repo, string branch)
    {
        runner.Write(repo, [Fetch, GitCommands.Origin, WorktreeWork.Heads(branch) + ":" + GitCommands.Refs.RemotesPrefix + GitCommands.Origin + "/" + branch], PushTimeout);
        merger.FastForward(repo, branch);
    }

    /// <summary>The commits, oldest first, on the detached copy of origin's branch; none of them when one doesn't apply.</summary>
    private void Apply(string folder, IReadOnlyList<string> commits, string onto)
    {
        try
        {
            git.Text(folder, [CherryPick, .. commits]);
        }
        catch (IOException e)
        {
            git.Result(folder, CherryPick, Abort);
            throw new IOException($"The agent's commits don't apply onto origin's {onto}. Nothing was pushed.", e);
        }
    }
}
