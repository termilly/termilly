using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Teams;

/// <summary>
/// A run's git, with git itself: the team branch in a landing worktree next to the repository, a worktree per task
/// from the team branch, and landing as a --no-ff merge there followed by the check. A failed merge or check is undone
/// in the landing worktree, so the team branch only ever has tasks that passed. Nothing is pushed.
/// </summary>
internal sealed partial class TeamGit(LocalGit git, IProcessRunner runner) : ITeamGit
{
    /// <summary>How long a check may take before it counts as failed.</summary>
    private static readonly TimeSpan CheckTimeout = TimeSpan.FromMinutes(20);
    /// <summary>How much of a failed check's output goes back to the builder.</summary>
    private const int TailLines = 15;
    private const string Head = "HEAD";
    private const string WindowsShell = "cmd.exe";
    /// <summary>Makes rev-parse name a commit, never a tree or a tag object.</summary>
    private const string CommitSuffix = "^{commit}";
    private const string BranchRef = "refs/heads/";
    private const string RevList = "rev-list";
    private const string Count = "--count";
    private const string Parents = "--parents";
    private const string OneCommit = "-1";
    private const string WholeMessage = "--format=%B";
    /// <summary>A merge commit and its two parents, as rev-list --parents lists them.</summary>
    private const int MergeIds = 3;
    /// <summary>Deletes a branch merged nowhere: only after rev-list said nothing is on it.</summary>
    private const string ForceDelete = "-D";
    /// <summary>worktree list --porcelain's line naming the branch a worktree has checked out.</summary>
    private const string WorktreeBranchLine = "branch ";
    private const string NoCommits = "0";
    private const string KeepChanges = "--keep";
    private const string FirstParent = "--first-parent";
    private const string WalkReflog = "--walk-reflogs";
    /// <summary>A reflog entry: the commit, a tab, and what moved the branch there.</summary>
    private const string HashAndAction = "--format=%H%x09%gs";
    private const string NoCommitId = "--no-commit-id";
    /// <summary>The reflog's words for a commit made on the branch itself.</summary>
    private static readonly string[] MadeBy = ["commit", "cherry-pick", "revert"];
    private const string NoRenames = "--no-renames";
    private const string FromTheTop = "--no-relative";
    private const string AllSubmodules = "--ignore-submodules=none";

    [System.Text.RegularExpressions.GeneratedRegex("^[0-9a-fA-F]{7,64}$")]
    private static partial System.Text.RegularExpressions.Regex CommitHash();

    public string? CurrentBranch(string folder)
    {
        try
        {
            return git.Text(folder, GitCommands.RevParse, GitCommands.Options.AbbrevRef, Head) is { Length: > 0 } branch && branch != Head ? branch : null;
        }
        catch (Exception e) when (e is IOException or ProgramMissingException or ProcessTimeoutException)
        {
            return null;
        }
    }

    public string StartTeamBranch(string repo, string teamBranch, string baseBranch) => Add(repo, teamBranch, baseBranch);

    public string AddTaskWorktree(string repo, string branch, string teamBranch) => Add(repo, branch, teamBranch);

    public string ReopenTaskWorktree(string repo, string branch)
    {
        var root = Root(repo);
        var path = Worktrees.PathFor(root, branch);
        if (Directory.Exists(path) && Worktrees.IsWorktree(path))
        {
            return path; // it stayed (files in it nobody committed)
        }
        git.Text(root, GitCommands.Worktree, GitCommands.Add, path, branch);
        Worktrees.CopyIncluded(root, path);
        return path;
    }

    public TaskWork WorkOf(string landingFolder, string teamBranch, string commit)
    {
        var from = git.Text(landingFolder, GitCommands.MergeBase, MergeAtTip(landingFolder, commit)?.Before ?? BranchRef + teamBranch, commit);
        var commits = int.Parse(git.Text(landingFolder, RevList, Count, from + GitCommands.Range + commit), System.Globalization.CultureInfo.InvariantCulture);
        var files = TeamDiff.Files(git, landingFolder, from, commit);
        return new TaskWork(from, commits, ChangeCount.Of(files), [.. files.Take(TaskWork.MostFiles)]);
    }

    public string HeadOf(string folder) => git.Text(folder, GitCommands.RevParse, Head);

    public IReadOnlyList<string> ChangedPaths(string folder, TaskSpan span)
    {
        var sinceStart = Differing(folder, span.Start, span.Commit);
        var own = MadeOn(folder, span.Branch);
        var sinceTeam = Differing(folder, TeamWorkIn(folder, span), span.Commit);
        // What differs from the team branch's work it has always counts (undoing that work is a change too). So does what
        // its own commits changed since its start, though the team branch has it as well (another task landed it).
        return [.. sinceTeam.Union(sinceStart.Where(own.Contains))];
    }

    private HashSet<string> Differing(string folder, string from, string to) =>
        // Your git settings must not hide a path: no rename pairing, submodules counted, paths from the top.
        Paths(git.Whole(folder, TeamDiff.Diff, GitCommands.NameOnly, GitCommands.Options.NulTerminated, NoRenames, FromTheTop, AllSubmodules, from, to, GitCommands.Options.Paths));

    private static HashSet<string> Paths(string nulSeparated) =>
        nulSeparated.Split('\0', StringSplitOptions.RemoveEmptyEntries).ToHashSet(StringComparer.Ordinal);

    /// <summary>
    /// The files touched by commits made on a branch, as its reflog tells them: history alone can't say once another
    /// task has taken one in. Merges, and what a merge or rebase brought, aren't among them.
    /// </summary>
    private HashSet<string> MadeOn(string folder, string branch)
    {
        var log = Lines(git.Whole(folder, GitCommands.Log, WalkReflog, HashAndAction, BranchRef + branch, GitCommands.Options.Paths));
        if (log.Length == 0)
        {
            throw new IOException($"git keeps no reflog of {branch} (core.logAllRefUpdates).");
        }
        return log.Select(line => line.Split('\t', 2))
            .Where(entry => MadeBy.Any(action => entry[1].StartsWith(action, StringComparison.Ordinal)))
            .SelectMany(entry => Paths(git.Whole(folder, GitCommands.DiffTree, GitCommands.Recursive, GitCommands.Options.NulTerminated, GitCommands.NameOnly, NoRenames, NoCommitId, entry[0])))
            .ToHashSet(StringComparer.Ordinal);
    }

    /// <summary>
    /// The newest the team branch itself got to since the task started that the commit has (the task merged or rebased
    /// onto it); else its start.
    /// </summary>
    private string TeamWorkIn(string folder, TaskSpan span)
    {
        // One list of what the commit has, not a question per commit: git failing must never read as "not in it".
        var has = Lines(git.Whole(folder, RevList, span.Start + GitCommands.Range + span.Commit)).ToHashSet(StringComparer.Ordinal);
        return Lines(git.Whole(folder, RevList, FirstParent, span.Start + GitCommands.Range + BranchRef + span.TeamBranch))
            .FirstOrDefault(has.Contains) ?? span.Start;
    }

    private static string[] Lines(string output) => output.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    public bool HasCommit(string folder, string commit, string older)
    {
        try
        {
            git.Text(folder, GitCommands.MergeBase, GitCommands.IsAncestor, older, commit);
            return true;
        }
        catch (IOException)
        {
            return false; // not in it, or one of them is gone
        }
    }

    /// <summary>The team branch's last merge when it's this commit's: a restart cut its landing off after the merge.</summary>
    private TaskMerge? MergeAtTip(string landingFolder, string commit)
    {
        // "the commit and its parents": a merge of the task has the team branch before it, then the task's commit.
        var ids = git.Text(landingFolder, RevList, Parents, OneCommit, Head).Split(' ');
        return ids.Length == MergeIds && git.Text(landingFolder, GitCommands.RevParse, commit + CommitSuffix) == ids[2] ? new TaskMerge(ids[1], ids[0]) : null;
    }

    public string? CommitOnBranch(string folder, string branch, string given)
    {
        if (!CommitHash().IsMatch(given))
        {
            return null; // a hash, not a name: a name moves
        }
        try
        {
            var full = git.Text(folder, GitCommands.RevParse, GitCommands.Verify, GitCommands.Options.EndOfOptions, given + CommitSuffix);
            if (!full.StartsWith(given, StringComparison.OrdinalIgnoreCase))
            {
                return null; // a branch or tag named like a hash
            }
            git.Text(folder, GitCommands.MergeBase, GitCommands.IsAncestor, full, BranchRef + branch);
            return full;
        }
        catch (IOException)
        {
            return null; // not a commit, or not on this branch
        }
    }

    public void DropBranchIfEmpty(string repo, string branch, string baseBranch)
    {
        // Full ref names: a tag named like the branch must not answer for it.
        if (git.Text(Root(repo), RevList, Count, $"{BranchRef}{baseBranch}..{BranchRef}{branch}") == NoCommits)
        {
            git.Text(Root(repo), GitCommands.Branch, ForceDelete, branch);
        }
    }

    public bool IsUntouched(string folder) => !Worktrees.HasSomeonesFiles(git, folder);

    public void RemoveWorktree(string repo, string folder)
    {
        if (!Directory.Exists(folder))
        {
            return;
        }
        if (Worktrees.IsWorktree(folder))
        {
            try
            {
                git.Text(Root(repo), GitCommands.Worktree, "remove", GitCommands.Options.Force, folder);
                ParentGone(folder);
            }
            catch (IOException) when (!Worktrees.IsWorktree(folder) && !Worktrees.HasAnything(folder))
            {
                // Windows: git removed the worktree but not its folder, which a member's closing terminal is still in.
                // Empty, it holds nothing to lose; it goes the next time (Close the run).
            }
        }
        else
        {
            RemoveLeftover(folder);
        }
    }

    public bool RemoveLeftover(string folder)
    {
        if (!Directory.Exists(folder))
        {
            return !ParentGone(folder); // the folder went; "repo.worktrees" may still be waiting
        }
        if (Worktrees.IsWorktree(folder) || Worktrees.HasAnything(folder))
        {
            return false;
        }
        return !(DeleteEmpty(folder) && ParentGone(folder));
    }

    /// <summary>A folder left empty when its worktree went (a terminal was in it); still in use, it stays. True when it went.</summary>
    private static bool DeleteEmpty(string folder)
    {
        try
        {
            Directory.Delete(folder);
            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return false; // in use: nothing in it to lose
        }
    }

    /// <summary>The last worktree out takes "repo.worktrees" with it; false when it's empty but still in use.</summary>
    private static bool ParentGone(string folder)
    {
        try
        {
            Worktrees.RemoveEmptyParent(folder);
            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    public string? DeleteMergedBranch(string repo, string branch, string into)
    {
        var root = Root(repo);
        try
        {
            if (CheckedOut(root).Contains(BranchRef + branch))
            {
                return null;
            }
            // Full ref names: a tag named like the branch must not answer for it.
            var tip = git.Text(root, GitCommands.RevParse, GitCommands.Verify, GitCommands.Options.Quiet, BranchRef + branch);
            git.Text(root, GitCommands.MergeBase, GitCommands.IsAncestor, tip, BranchRef + into);
            // Deleted only at the tip checked: a commit added meanwhile makes it fail, and the branch stays.
            git.Text(root, GitCommands.UpdateRef, GitCommands.DeleteRef, BranchRef + branch, tip);
            return tip;
        }
        catch (IOException)
        {
            return null; // work on it isn't merged, it moved, or it's gone
        }
    }

    /// <summary>The branches checked out in the repository's worktrees, as full ref names.</summary>
    private HashSet<string> CheckedOut(string root) =>
        git.Text(root, GitCommands.Worktree, GitCommands.List, GitCommands.Porcelain).Split('\n')
            .Select(l => l.TrimEnd('\r')).Where(l => l.StartsWith(WorktreeBranchLine, StringComparison.Ordinal))
            .Select(l => l[WorktreeBranchLine.Length..]).ToHashSet(StringComparer.Ordinal);

    public void MakeBranch(string repo, string branch, string at) => git.Text(Root(repo), GitCommands.Branch, branch, at);

    public async Task<LandOutcome> LandAsync(string landingFolder, string commit, string message, string check)
    {
        if (Worktrees.InMerge(git, landingFolder))
        {
            // Someone's merge there: a failed merge of ours would be undone with merge --abort, which would end theirs.
            throw new IOException($"{landingFolder} is in the middle of a merge: finish or abort it there, then Go on.");
        }
        // Merged already (a restart cut it off before its check ended): what's undone or counted is that merge.
        // By its message too: another task may have reported the same commit.
        var cutOff = git.Text(landingFolder, GitCommands.Log, OneCommit, WholeMessage).Trim() == message.Trim() ? MergeAtTip(landingFolder, commit) : null;
        var before = cutOff?.Before ?? git.Text(landingFolder, GitCommands.RevParse, Head);
        var status = git.Text(landingFolder, GitCommands.Status, GitCommands.Options.Porcelain);
        try
        {
            git.Text(landingFolder, GitCommands.Merge, "--no-ff", "-m", message, commit);
        }
        catch (IOException e)
        {
            TryUndo(landingFolder, GitCommands.Merge, "--abort");
            return new LandOutcome(false, $"It doesn't merge into the team branch ({e.Message}). Rebase your branch onto the team branch, resolve it, commit, and report again.", Stuck: !IsBack(landingFolder, before, status));
        }
        if (check.Length > 0)
        {
            var failed = await CheckAsync(landingFolder, check).ConfigureAwait(false);
            if (failed is not null)
            {
                // --keep, never --hard: changes someone made in the team's folder stay, or the undo stops and the run asks you.
                TryUndo(landingFolder, GitCommands.Reset, KeepChanges, before);
                return new LandOutcome(false, $"The check \"{check}\" failed after merging it: {failed}", Stuck: !IsBack(landingFolder, before, status));
            }
        }
        var merged = git.Text(landingFolder, GitCommands.RevParse, Head);
        return new LandOutcome(true, "", merged, Changes: CountOrNone(landingFolder, before, merged), Merge: merged == before ? null : new TaskMerge(before, merged));
    }

    /// <summary>A new branch from <paramref name="start"/> in its own worktree next to the repository, with .worktreeinclude's files.</summary>
    private string Add(string repo, string branch, string start)
    {
        var root = Root(repo);
        var path = Worktrees.PathFor(root, branch);
        if (Directory.Exists(path))
        {
            throw new TeamRuleException($"{path} already exists.");
        }
        git.Text(root, GitCommands.Worktree, GitCommands.Add, GitCommands.Options.NewBranch, branch, path, start);
        Worktrees.CopyIncluded(root, path);
        return path;
    }

    private string Root(string folder) => Path.GetFullPath(git.Text(folder, GitCommands.RevParse, GitCommands.Options.ShowTopLevel));

    /// <summary>Whether the landing worktree is as it was before the merge: at that commit, its status the same (nothing merged half way).</summary>
    private bool IsBack(string folder, string before, string status)
    {
        try
        {
            return git.Text(folder, GitCommands.RevParse, Head) == before && git.Text(folder, GitCommands.Status, GitCommands.Options.Porcelain) == status;
        }
        catch (IOException)
        {
            return false; // it can't even be looked at
        }
    }

    private void TryUndo(string folder, params string[] args)
    {
        try
        {
            git.Text(folder, args);
        }
        catch (IOException)
        {
            // nothing to undo (no merge in progress)
        }
    }

    /// <summary>What a task changed, for the summary: none when git can't say (it's in all the same).</summary>
    private ChangeCount? CountOrNone(string folder, string from, string to)
    {
        try
        {
            return TeamDiff.Count(git, folder, from, to);
        }
        catch (Exception e) when (e is IOException or ProcessTimeoutException or ProgramMissingException)
        {
            return null;
        }
    }

    /// <summary>Runs the check: null when it passed, else what it said (or that it took too long, or couldn't start).</summary>
    public async Task<string?> CheckAsync(string folder, string check)
    {
        try
        {
            var result = await runner.RunAsync(CheckRequest(folder, check)).ConfigureAwait(false);
            return result.Succeeded ? null : Tail(result.Text + "\n" + result.Error);
        }
        catch (ProcessTimeoutException)
        {
            return $"it took longer than {CheckTimeout.TotalMinutes:0} minutes";
        }
        catch (Exception e) when (e is ProgramMissingException or IOException or System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            return e.Message; // it couldn't even start
        }
    }

    /// <summary>The check, through the system's shell, as typed.</summary>
    private static ProcessRequest CheckRequest(string folder, string check) =>
        (OperatingSystem.IsWindows() ? new ProcessRequest(WindowsShell, ["/d", "/s", "/c", check]) : new ProcessRequest("/bin/sh", ["-c", check]))
        with { WorkingDirectory = folder, Timeout = CheckTimeout };

    private static string Tail(string output)
    {
        var lines = output.Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(l => l.TrimEnd('\r')).Where(l => l.Trim().Length > 0).ToList();
        return string.Join(" / ", lines.TakeLast(TailLines));
    }
}
