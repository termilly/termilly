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
    /// <summary>Deletes a branch merged nowhere: only after rev-list said nothing is on it.</summary>
    private const string ForceDelete = "-D";
    private const string NoCommits = "0";
    private const string KeepChanges = "--keep";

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
            git.Text(folder, "merge-base", "--is-ancestor", full, BranchRef + branch);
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

    public void RemoveLeftover(string folder)
    {
        if (Directory.Exists(folder) && !Worktrees.IsWorktree(folder) && !Worktrees.HasAnything(folder))
        {
            DeleteEmpty(folder);
        }
    }

    /// <summary>A folder left empty when its worktree went (a terminal was in it); still in use, it stays, holding nothing.</summary>
    private static void DeleteEmpty(string folder)
    {
        try
        {
            Directory.Delete(folder);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // in use: nothing in it to lose
        }
    }

    public async Task<LandOutcome> LandAsync(string landingFolder, string commit, string message, string check)
    {
        if (Worktrees.InMerge(git, landingFolder))
        {
            // Someone's merge there: a failed merge of ours would be undone with merge --abort, which would end theirs.
            throw new IOException($"{landingFolder} is in the middle of a merge: finish or abort it there, then Go on.");
        }
        var before = git.Text(landingFolder, GitCommands.RevParse, Head);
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
        return new LandOutcome(true, "", merged, Changes: CountOrNone(landingFolder, before, merged));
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
