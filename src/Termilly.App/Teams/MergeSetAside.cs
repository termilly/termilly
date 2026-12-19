using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Teams;

/// <summary>
/// Your changes that aren't committed, in files the team's merge changes too: git won't merge over them, so they're
/// set aside (git stash) for the merge and put back after it. When putting them back clashes with what the team
/// changed, the merge is undone and they're put back on your branch as it was.
/// </summary>
internal sealed class MergeSetAside(LocalGit git)
{
    private const string Stash = "stash";
    private const string Push = "push";
    private const string Pop = "pop";
    private const string Message = "-m";
    private const string Keep = "--keep";
    private const string DeletedOnly = "--diff-filter=D";
    /// <summary>The newest set-aside: the one just made.</summary>
    private const string Newest = "stash@{0}";

    /// <summary>Files changed in your folder but not added, that the team branch changes too since it left yours.</summary>
    public IReadOnlyList<string> Clashing(string repo, string baseBranch, string teamBranch)
    {
        var changed = Files(repo, TeamDiff.Diff);
        if (changed.Length == 0)
        {
            return [];
        }
        var team = Files(repo, TeamDiff.Diff, baseBranch + TeamDiff.SinceFork + teamBranch, GitCommands.Options.Paths).ToHashSet(StringComparer.Ordinal);
        return [.. changed.Where(team.Contains)];
    }

    /// <summary>
    /// The first file you changed that the team deletes, if one is: putting your changes back over a deleted file
    /// can't be undone cleanly, so the merge waits until yours are committed.
    /// </summary>
    public string? DeletedByTeam(string repo, string baseBranch, string teamBranch)
    {
        var changed = Files(repo, TeamDiff.Diff);
        if (changed.Length == 0)
        {
            return null;
        }
        var deleted = Files(repo, TeamDiff.Diff, DeletedOnly, baseBranch + TeamDiff.SinceFork + teamBranch, GitCommands.Options.Paths).ToHashSet(StringComparer.Ordinal);
        return changed.FirstOrDefault(deleted.Contains);
    }

    /// <summary>What the summary says about them: they're set aside for the merge and put back.</summary>
    public static string Note(IReadOnlyList<string> files) =>
        $"Your changes that aren't committed in {string.Join(", ", files)} are set aside for the merge and put back.";

    /// <summary>
    /// Runs the merge with the files set aside, and puts them back. Throws when they clash with the team's changes,
    /// with the merge undone and your changes as they were.
    /// </summary>
    public void Around(string repo, string before, IReadOnlyList<string> files, string label, Action merge)
    {
        if (files.Count == 0)
        {
            merge();
            return;
        }
        git.Text(repo, [Stash, Push, GitCommands.Options.Quiet, Message, label, GitCommands.Options.Paths, .. files]);
        try
        {
            merge();
        }
        catch (Exception e) when (e is IOException or TeamRuleException)
        {
            PutBack(repo); // the merge left your branch as it was: they go back cleanly
            throw;
        }
        try
        {
            PutBack(repo);
        }
        catch (IOException)
        {
            // They clash with the team's changes: the merge goes, and they go back where they were made.
            git.Text(repo, [GitCommands.Checkout, GitCommands.Head, GitCommands.Options.Paths, .. files]);
            git.Text(repo, GitCommands.Reset, GitCommands.Options.Quiet, Keep, before);
            PutBack(repo);
            throw new TeamRuleException($"Your changes that aren't committed in {string.Join(", ", files)} clash with the team's: nothing was merged. Commit yours, then Try again, or open a pull request.");
        }
    }

    private void PutBack(string repo) => git.Text(repo, Stash, Pop, GitCommands.Options.Quiet, Newest);

    private string[] Files(string repo, params string[] args) =>
        git.Text(repo, [.. args.Take(1), GitCommands.Options.NulTerminated, GitCommands.NameOnly, .. args.Skip(1)]).Split('\0', StringSplitOptions.RemoveEmptyEntries);
}
