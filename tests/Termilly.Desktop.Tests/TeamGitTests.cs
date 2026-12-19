using System.IO;
using Termilly.Desktop.Teams;

namespace Termilly.Desktop.Tests;

/// <summary>A run's git on a real repository: team branch, a worktree per task, landing with the check.</summary>
public sealed class TeamGitTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), $"termilly-teamgit-{Guid.NewGuid():N}");
    private readonly TeamGit _git = new(TestServices.Git, TestServices.Runner);
    private string Repo => Path.Combine(_root, "app");

    public TeamGitTests()
    {
        Directory.CreateDirectory(Repo);
        Git(Repo, "init", "-q", "-b", "main");
        Git(Repo, "config", "user.email", "test@example.com");
        Git(Repo, "config", "user.name", "Test");
        File.WriteAllText(Path.Combine(Repo, "readme.md"), "hi");
        Git(Repo, "add", ".");
        Git(Repo, "commit", "-q", "-m", "first");
    }

    private static string Git(string folder, params string[] args) => TestServices.Git.Text(folder, args);

    public void Dispose()
    {
        try
        {
            foreach (var file in Directory.EnumerateFiles(_root, "*", SearchOption.AllDirectories))
            {
                File.SetAttributes(file, FileAttributes.Normal);
            }
            Directory.Delete(_root, recursive: true);
        }
        catch (IOException)
        {
        }
    }

    private string Task(string branch, string file)
    {
        var folder = _git.AddTaskWorktree(Repo, branch, "team/x");
        File.WriteAllText(Path.Combine(folder, file), file);
        Git(folder, "add", ".");
        Git(folder, "commit", "-q", "-m", file);
        return folder;
    }

    [Fact]
    public async Task A_task_lands_on_the_team_branch_and_the_repository_stays_on_its_branch()
    {
        Assert.Equal("main", _git.CurrentBranch(Repo));
        var landing = _git.StartTeamBranch(Repo, "team/x", "main");
        Task("team/x-1", "one.txt");

        var outcome = await _git.LandAsync(landing, "team/x-1", "Team x: #1", "exit 0");

        Assert.True(outcome.Ok, outcome.Why);
        Assert.True(File.Exists(Path.Combine(landing, "one.txt")));
        Assert.Equal("main", _git.CurrentBranch(Repo));
        Assert.False(File.Exists(Path.Combine(Repo, "one.txt")));
    }

    [Fact]
    public async Task The_reviewed_commit_lands_without_what_came_after_it()
    {
        var landing = _git.StartTeamBranch(Repo, "team/x", "main");
        var folder = Task("team/x-1", "one.txt");
        var reviewed = Git(folder, "rev-parse", "HEAD");
        File.WriteAllText(Path.Combine(folder, "later.txt"), "after the review");
        Git(folder, "add", ".");
        Git(folder, "commit", "-q", "-m", "later");

        var outcome = await _git.LandAsync(landing, reviewed[..7], "Team x: #1", "");

        Assert.True(outcome.Ok, outcome.Why);
        Assert.True(File.Exists(Path.Combine(landing, "one.txt")));
        Assert.False(File.Exists(Path.Combine(landing, "later.txt")));
    }

    [Fact]
    public void A_reported_commit_is_a_hash_on_the_task_branch_given_as_its_full_id()
    {
        _git.StartTeamBranch(Repo, "team/x", "main");
        var folder = Task("team/x-1", "one.txt");
        var head = Git(folder, "rev-parse", "HEAD");

        Assert.Equal(head, _git.CommitOnBranch(folder, "team/x-1", head[..8]));
        Assert.Null(_git.CommitOnBranch(folder, "team/x-1", "team/x-1")); // a name moves: refused
        Assert.Null(_git.CommitOnBranch(folder, "team/x-1", "HEAD"));
        Assert.Null(_git.CommitOnBranch(folder, "team/x-1", "ffffffff"));
        Git(folder, "branch", "deadbeef"); // a branch named like a hash, at a commit on the task branch
        Assert.Null(_git.CommitOnBranch(folder, "team/x-1", "deadbeef"));
        var other = Task("team/x-2", "two.txt");
        Assert.Null(_git.CommitOnBranch(folder, "team/x-1", Git(other, "rev-parse", "HEAD"))); // another task's commit
        // Checked out elsewhere, the worktree's own commits still aren't the task branch's.
        Git(folder, "checkout", "-q", "-b", "elsewhere");
        File.WriteAllText(Path.Combine(folder, "x.txt"), "x");
        Git(folder, "add", ".");
        Git(folder, "commit", "-q", "-m", "elsewhere");
        Assert.Null(_git.CommitOnBranch(folder, "team/x-1", Git(folder, "rev-parse", "HEAD")));
    }

    [Fact]
    public async Task A_failed_check_undoes_the_merge_and_says_why()
    {
        var landing = _git.StartTeamBranch(Repo, "team/x", "main");
        var before = Git(landing, "rev-parse", "HEAD");
        Task("team/x-1", "one.txt");

        var outcome = await _git.LandAsync(landing, "team/x-1", "Team x: #1", "echo two tests failed&& exit 1");

        Assert.False(outcome.Ok);
        Assert.Contains("two tests failed", outcome.Why);
        Assert.Equal(before, Git(landing, "rev-parse", "HEAD"));
    }

    [Fact]
    public async Task A_conflict_is_aborted_and_sent_back()
    {
        var landing = _git.StartTeamBranch(Repo, "team/x", "main");
        Task("team/x-1", "same.txt");
        var second = _git.AddTaskWorktree(Repo, "team/x-2", "team/x");
        File.WriteAllText(Path.Combine(second, "same.txt"), "different");
        Git(second, "add", ".");
        Git(second, "commit", "-q", "-m", "other");
        Assert.True((await _git.LandAsync(landing, "team/x-1", "#1", "")).Ok);

        var outcome = await _git.LandAsync(landing, "team/x-2", "#2", "");

        Assert.False(outcome.Ok);
        Assert.Contains("Rebase", outcome.Why);
        Assert.Empty(Git(landing, "status", "--porcelain"));
    }

    [Fact]
    public async Task What_a_task_changed_is_read_from_where_its_branch_left_the_team_branch()
    {
        var landing = _git.StartTeamBranch(Repo, "team/x", "main");
        var before = Git(landing, "rev-parse", "HEAD");
        var folder = Task("team/x-1", "one.txt");
        File.WriteAllText(Path.Combine(folder, "š.txt"), "a\nb\n");
        Git(folder, "add", ".");
        Git(folder, "commit", "-q", "-m", "more");
        Task("team/x-2", "two.txt");
        Assert.True((await _git.LandAsync(landing, "team/x-2", "#2", "")).Ok); // the team branch moved on meanwhile

        var work = _git.WorkOf(landing, "team/x", Git(folder, "rev-parse", "HEAD"));

        Assert.Equal((before, 2, new ChangeCount(2, 3, 0)), (work.From, work.Commits, work.Total));
        Assert.Equal([new TaskFile("one.txt", 1, 0), new TaskFile("š.txt", 2, 0)], work.Files);
    }

    [Fact]
    public async Task A_landing_says_its_merge_which_takes_the_task_back_out()
    {
        var landing = _git.StartTeamBranch(Repo, "team/x", "main");
        var before = Git(landing, "rev-parse", "HEAD");
        Task("team/x-1", "one.txt");

        var first = await _git.LandAsync(landing, "team/x-1", "#1", "");
        Assert.Equal(new TaskMerge(before, Git(landing, "rev-parse", "HEAD")), first.Merge);
        var task = Git(Repo, "rev-parse", "team/x-1");
        Assert.True(_git.HasCommit(landing, first.Merge!.Commit, task));
        Assert.False(_git.HasCommit(landing, before, task));

        new TeamFinishGit(TestServices.Git, TestServices.Runner, TestServices.GitRunner, null!).UndoMergeCommit(landing, first.Merge.Before, first.Merge.Commit);
        Assert.False(File.Exists(Path.Combine(landing, "one.txt")));
    }

    [Fact]
    public async Task A_landing_cut_off_after_its_merge_is_that_merge_when_tried_again()
    {
        var landing = _git.StartTeamBranch(Repo, "team/x", "main");
        var before = Git(landing, "rev-parse", "HEAD");
        Task("team/x-1", "one.txt");
        var commit = Git(Repo, "rev-parse", "team/x-1");
        var first = await _git.LandAsync(landing, commit, "#1", "");

        Assert.Equal((before, 1, 1), (_git.WorkOf(landing, "team/x", commit).From, _git.WorkOf(landing, "team/x", commit).Commits, _git.WorkOf(landing, "team/x", commit).Total.Files));
        var again = await _git.LandAsync(landing, commit, "#1", "");
        Assert.Equal((first.Merge, first.Changes), (again.Merge, again.Changes));

        Assert.False((await _git.LandAsync(landing, commit, "#2", "exit 1")).Ok);
        Assert.Equal(first.Merge!.Commit, Git(landing, "rev-parse", "HEAD")); // another task with the same commit leaves #1's merge in
        Assert.False((await _git.LandAsync(landing, commit, "#1", "exit 1")).Ok);
        Assert.Equal(before, Git(landing, "rev-parse", "HEAD")); // the check failed: the merge is out again
    }

    [Fact]
    public void A_removed_task_worktree_opens_again_on_its_branch_and_one_still_there_stays()
    {
        _git.StartTeamBranch(Repo, "team/x", "main");
        var folder = Task("team/x-1", "one.txt");
        Assert.Equal(folder, _git.ReopenTaskWorktree(Repo, "team/x-1"));
        _git.RemoveWorktree(Repo, folder);

        Assert.Equal(folder, _git.ReopenTaskWorktree(Repo, "team/x-1"));

        Assert.True(File.Exists(Path.Combine(folder, "one.txt")));
        Assert.Equal("team/x-1", _git.CurrentBranch(folder));
    }

    [Fact]
    public void A_landed_task_worktree_is_removed_and_its_branch_kept()
    {
        _git.StartTeamBranch(Repo, "team/x", "main");
        var folder = Task("team/x-1", "one.txt");

        _git.RemoveWorktree(Repo, folder);

        Assert.False(Directory.Exists(folder));
        Assert.Contains("team/x-1", Git(Repo, "branch", "--list", "team/x-1"));
    }

    [Fact]
    public void A_worktree_a_closing_terminal_is_still_in_goes_without_an_error_and_its_empty_folder_goes_on_the_next_try()
    {
        _git.StartTeamBranch(Repo, "team/x", "main");
        var folder = Task("team/x-1", "one.txt");
        // A process whose folder is the worktree, as a member's shell is for a moment after its terminal closes. Windows
        // won't delete a folder a process is in; elsewhere it will, and the folder simply goes the first time.
        using var inIt = InFolder(folder);
        try
        {
            _git.RemoveWorktree(Repo, folder);

            Assert.DoesNotContain(folder.Replace('\\', '/'), Git(Repo, "worktree", "list").Replace('\\', '/'), StringComparison.OrdinalIgnoreCase);
            Assert.False(File.Exists(Path.Combine(folder, "one.txt")));
        }
        finally
        {
            inIt.Kill(entireProcessTree: true);
            inIt.WaitForExit();
        }

        // Windows can hold the folder a moment after the process is gone (its handle, a virus scan): the run tries again
        // later, so the test does too.
        Assert.True(SpinWait.SpinUntil(() => !_git.RemoveLeftover(folder), TimeSpan.FromSeconds(10)));
        Assert.False(Directory.Exists(folder));
    }

    [Fact]
    public void A_leftover_is_only_a_folder_left_empty_a_worktree_or_a_folder_with_files_stays()
    {
        _git.StartTeamBranch(Repo, "team/x", "main");
        var worktree = Task("team/x-1", "one.txt");
        Directory.CreateDirectory(Path.Combine(worktree, "bin"));
        File.WriteAllText(Path.Combine(worktree, "bin", "private.txt"), "kept"); // ignored or not, it's someone's
        var withFiles = Path.Combine(_root, "left-with-files");
        Directory.CreateDirectory(withFiles);
        File.WriteAllText(Path.Combine(withFiles, "notes.txt"), "mine");
        var empty = Path.Combine(_root, "left-empty");
        Directory.CreateDirectory(empty);

        _git.RemoveLeftover(worktree);
        _git.RemoveLeftover(withFiles);
        _git.RemoveLeftover(empty);

        Assert.True(File.Exists(Path.Combine(worktree, "bin", "private.txt")));
        Assert.True(File.Exists(Path.Combine(withFiles, "notes.txt")));
        Assert.False(Directory.Exists(empty));
    }

    /// <summary>A quiet process (no window) sitting in a folder until it's killed.</summary>
    private static System.Diagnostics.Process InFolder(string folder)
    {
        var windows = OperatingSystem.IsWindows();
        var start = new System.Diagnostics.ProcessStartInfo(windows ? "cmd.exe" : "sleep")
        {
            WorkingDirectory = folder, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true,
        };
        foreach (var arg in windows ? ["/c", "ping -n 60 127.0.0.1 >nul"] : new[] { "60" })
        {
            start.ArgumentList.Add(arg);
        }
        return System.Diagnostics.Process.Start(start) ?? throw new InvalidOperationException("The process didn't start.");
    }

    [Fact]
    public void An_empty_team_branch_goes_one_with_a_commit_stays_even_with_a_tag_of_its_name_at_the_base()
    {
        var empty = _git.StartTeamBranch(Repo, "team/empty", "main");
        var landing = _git.StartTeamBranch(Repo, "team/x", "main");
        File.WriteAllText(Path.Combine(landing, "work.txt"), "work");
        Git(landing, "add", ".");
        Git(landing, "commit", "-q", "-m", "work");
        Git(Repo, "tag", "team/x", "main");
        Git(Repo, "worktree", "remove", "--force", landing);
        Git(Repo, "worktree", "remove", "--force", empty);

        _git.DropBranchIfEmpty(Repo, "team/empty", "main");
        _git.DropBranchIfEmpty(Repo, "team/x", "main");

        Assert.Equal("", Git(Repo, "branch", "--list", "team/empty"));
        Assert.Contains("team/x", Git(Repo, "branch", "--list", "team/x"), StringComparison.Ordinal);
    }

    [Fact]
    public void A_worktree_with_an_ignored_or_untracked_file_is_not_untouched()
    {
        var landing = _git.StartTeamBranch(Repo, "team/x", "main");
        Assert.True(_git.IsUntouched(landing));
        File.WriteAllText(Path.Combine(Repo, ".git", "info", "exclude"), "local.env\n");
        File.WriteAllText(Path.Combine(landing, "local.env"), "secret");
        Assert.False(_git.IsUntouched(landing));
    }

    [Fact]
    public void Build_output_in_an_ignored_folder_doesnt_count_but_an_ignored_file_does()
    {
        var landing = _git.StartTeamBranch(Repo, "team/x", "main");
        File.WriteAllText(Path.Combine(Repo, ".git", "info", "exclude"), "bin/\n.env\n");
        Directory.CreateDirectory(Path.Combine(landing, "bin"));
        File.WriteAllText(Path.Combine(landing, "bin", "app.dll"), "built");
        Assert.True(_git.IsUntouched(landing));
        File.WriteAllText(Path.Combine(landing, ".env"), "secret");
        Assert.False(_git.IsUntouched(landing));
    }

    [Fact]
    public async Task A_failed_check_keeps_changes_someone_made_in_the_teams_folder()
    {
        var landing = _git.StartTeamBranch(Repo, "team/x", "main");
        File.WriteAllText(Path.Combine(landing, "readme.md"), "edited by hand");
        Task("team/x-1", "one.txt");

        var outcome = await _git.LandAsync(landing, "team/x-1", "Team x: #1", "exit 1");

        Assert.False(outcome.Ok);
        Assert.Equal("edited by hand", File.ReadAllText(Path.Combine(landing, "readme.md")));
    }

    [Fact]
    public async Task Accepting_a_task_leaves_a_merge_you_have_going_in_the_teams_folder_alone()
    {
        var landing = _git.StartTeamBranch(Repo, "team/x", "main");
        Task("team/x-1", "one.txt");
        var mergeHead = Path.Combine(landing, Git(landing, "rev-parse", "--git-path", "MERGE_HEAD"));
        File.WriteAllText(mergeHead, Git(landing, "rev-parse", "HEAD") + "\n");

        await Assert.ThrowsAsync<IOException>(() => _git.LandAsync(landing, "team/x-1", "Team x: #1", ""));
        Assert.True(File.Exists(mergeHead));
    }

    [Fact]
    public void A_branch_goes_only_once_its_work_is_merged_and_it_isnt_checked_out_and_can_be_made_again()
    {
        var landing = _git.StartTeamBranch(Repo, "team/x", "main");
        var merged = Task("team/x-1", "one.txt");
        var unmerged = Task("team/x-2", "two.txt");
        Git(landing, "merge", "-q", "--no-ff", "-m", "land 1", "team/x-1");
        var tip = Git(Repo, "rev-parse", "team/x-1");

        // Still checked out in its worktree: it stays.
        Assert.Null(_git.DeleteMergedBranch(Repo, "team/x-1", "team/x"));
        Git(Repo, "worktree", "remove", "--force", merged);
        Git(Repo, "worktree", "remove", "--force", unmerged);

        Assert.Equal(tip, _git.DeleteMergedBranch(Repo, "team/x-1", "team/x"));
        Assert.Null(_git.DeleteMergedBranch(Repo, "team/x-2", "team/x"));
        Assert.Equal("", Git(Repo, "branch", "--list", "team/x-1"));
        Assert.Contains("team/x-2", Git(Repo, "branch", "--list", "team/x-2"), StringComparison.Ordinal);

        _git.MakeBranch(Repo, "team/x-1", tip);
        Assert.Equal(tip, Git(Repo, "rev-parse", "team/x-1"));
    }

    [Fact]
    public void A_leftover_still_in_use_says_so_and_the_last_one_out_takes_the_worktrees_folder_with_it()
    {
        var landing = _git.StartTeamBranch(Repo, "team/x", "main");
        Git(Repo, "worktree", "remove", "--force", landing);
        Directory.CreateDirectory(landing);
        var parent = Path.GetDirectoryName(landing)!;

        Assert.False(_git.RemoveLeftover(landing), "an empty leftover goes");
        Assert.False(Directory.Exists(landing));
        Assert.False(Directory.Exists(parent), "and repo.worktrees, empty, with it");
        Assert.False(_git.RemoveLeftover(landing), "nothing left: nothing to try again");
    }

    [Fact]
    public void The_last_worktree_removed_takes_the_worktrees_folder_with_it()
    {
        var landing = _git.StartTeamBranch(Repo, "team/x", "main");

        _git.RemoveWorktree(Repo, landing);

        Assert.False(Directory.Exists(Path.GetDirectoryName(landing)));
    }
}
