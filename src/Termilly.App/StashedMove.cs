using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>
/// Moves the branch a folder is on ahead to a commit made elsewhere (a fast-forward), stashing the user's uncommitted
/// changes for it and putting them back after: the done card's Stash and merge. Only when git says beforehand that they
/// fit on the commit; until then nothing in the folder is touched.
/// </summary>
internal static partial class StashedMove
{
    private const string Stash = "stash";
    private const string Create = "create";
    private const string Apply = "apply";
    private const string Drop = "drop";
    private const string Store = "store";
    private const string OnlyOne = "-1";
    private const string SubjectLine = "--format=%s";
    /// <summary>stash list: each entry's place, commit and name.</summary>
    private const string EntryLine = "--format=%gd %H %gs";
    private const int EntryParts = 3;
    private const string DeletedOnly = "--diff-filter=D";
    /// <summary>apply: what was staged is staged again.</summary>
    private const string WithIndex = "--index";
    private const string MessageOption = "-m";
    private const string StashName = "Termilly: changes stashed for a merge ";
    private const string MergeBaseOption = "--merge-base=";

    /// <summary>Moves the branch to <paramref name="commit"/>. <paramref name="files"/>: those in the way, for the card when they can't be stashed.</summary>
    public static void To(LocalGit git, string folder, string commit, IReadOnlyList<string> files)
    {
        if (files.Count == 0)
        {
            FastForward(git, folder, commit);
            return;
        }
        RequireFits(git, folder, commit, files);
        var name = StashName + Guid.NewGuid().ToString("N");
        git.Text(folder, Stash, GitCommands.Push, GitCommands.Options.Quiet, MessageOption, name);
        if (Find(git, folder, name) is not { } mine)
        {
            // Committed or undone meanwhile: there was nothing left to stash.
            FastForward(git, folder, commit);
            return;
        }
        try
        {
            FastForward(git, folder, commit);
        }
        catch (IOException e)
        {
            if (PutBack(git, folder, name, mine) is { } lost)
            {
                throw new IOException($"Nothing was merged: {e.Message} {lost}", e);
            }
            throw;
        }
        if (PutBack(git, folder, name, mine) is { } left)
        {
            throw new IOException($"The merge is done. {left}");
        }
    }

    private static void FastForward(LocalGit git, string folder, string commit) =>
        git.Text(folder, GitCommands.Merge, WorktreeMerger.FastForwardOnly, WorktreeMerger.NoOverwriteIgnore, commit);

    /// <summary>One entry of the stash list: its place (stash@{0}), which moves as others stash, and its commit, which stays.</summary>
    private sealed record Entry(string Place, string Commit);

    /// <summary>The stash named <paramref name="name"/>, by its own name: another terminal or worktree may stash at any time.</summary>
    private static Entry? Find(LocalGit git, string folder, string name) => git.Text(folder, Stash, GitCommands.List, EntryLine).Split('\n')
        .Select(line => line.TrimEnd('\r').Split(' ', EntryParts))
        .Where(parts => parts.Length == EntryParts && parts[^1].EndsWith(name, StringComparison.Ordinal))
        .Select(parts => new Entry(parts[0], parts[1])).FirstOrDefault();

    /// <summary>Refuses, before anything is touched, changes git can't stash or that would conflict with <paramref name="commit"/>.</summary>
    private static void RequireFits(LocalGit git, string folder, string commit, IReadOnlyList<string> files)
    {
        var created = git.Result(folder, Stash, Create);
        if (!created.Succeeded || HasDeletedAndMadeAgain(git, folder))
        {
            throw new UncommittedInTheWayException("git can't stash the changes in the repository's folder. Nothing was merged.", files, canStash: false);
        }
        var changes = created.Text.Trim();
        if (changes.Length > 0 && !git.Result(folder, WorktreeWork.MergeTree, WorktreeWork.WriteTree, MergeBaseOption + GitCommands.Head, commit, changes).Succeeded)
        {
            throw new UncommittedInTheWayException("Your uncommitted changes conflict with the merge, so they couldn't be put back after it. Nothing was merged.", files, canStash: false);
        }
    }

    /// <summary>
    /// Whether a file staged as deleted is on disk again: git counts it as new, leaves it out of a stash, and would
    /// overwrite it.
    /// </summary>
    private static bool HasDeletedAndMadeAgain(LocalGit git, string folder) =>
        git.Text(folder, WorktreeWork.Diff, GitCommands.Cached, GitCommands.NameOnly, WorktreeWork.NoRenames, GitCommands.Options.NulTerminated, DeletedOnly, GitCommands.Head)
            .Split('\0', StringSplitOptions.RemoveEmptyEntries).Any(path => Path.Exists(Path.Combine(folder, path)));

    /// <summary>
    /// Puts the stash back, staged as it was, and drops it. Null when all went well; otherwise what the user needs to
    /// know, and the stash is kept: it may hold staged edits the files don't.
    /// </summary>
    private static string? PutBack(LocalGit git, string folder, string name, Entry mine)
    {
        if (!git.Result(folder, Stash, Apply, GitCommands.Options.Quiet, WithIndex, mine.Commit).Succeeded)
        {
            return git.Result(folder, Stash, Apply, GitCommands.Options.Quiet, mine.Commit).Succeeded
                ? "Your uncommitted changes are back, but not staged as they were. A copy is in git stash."
                : "Your uncommitted changes couldn't be put back. They are in git stash.";
        }
        if (Find(git, folder, name) is { } now)
        {
            DropOnly(git, folder, now);
        }
        return null;
    }

    /// <summary>Drops a stash. git takes only its place, which another stash made this instant may have: that one is stored again.</summary>
    private static void DropOnly(LocalGit git, string folder, Entry mine)
    {
        var dropped = DroppedCommit().Match(git.Result(folder, Stash, Drop, mine.Place).Text).Groups[1].Value;
        if (dropped.Length > 0 && dropped != mine.Commit)
        {
            git.Text(folder, Stash, Store, MessageOption, git.Text(folder, GitCommands.Log, OnlyOne, SubjectLine, dropped), dropped);
        }
    }

    /// <summary>What drop says: "Dropped stash@{0} (its commit)".</summary>
    [System.Text.RegularExpressions.GeneratedRegex(@"\(([0-9a-f]{40,64})\)\s*$")]
    private static partial System.Text.RegularExpressions.Regex DroppedCommit();
}
