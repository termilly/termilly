using System.IO;
using Termilly.Desktop.Teams;

namespace Termilly.Desktop.Tests;

/// <summary>Finishing a run on a real repository: what it changed, merging the team branch into yours and undoing it, the summary saved.</summary>
public sealed class TeamFinishGitTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), $"termilly-teamfinish-{Guid.NewGuid():N}");
    private readonly TeamGit _git = new(TestServices.Git, TestServices.Runner);
    private readonly TeamFinishGit _finish = new(TestServices.Git, TestServices.Runner, TestServices.GitRunner, null!);
    private string Repo => Path.Combine(_root, "app");
    private readonly string _landing;

    public TeamFinishGitTests()
    {
        Directory.CreateDirectory(Repo);
        Git(Repo, "init", "-q", "-b", "main");
        Git(Repo, "config", "user.email", "test@example.com");
        Git(Repo, "config", "user.name", "Test");
        Commit(Repo, "readme.md", "hi");
        _landing = _git.StartTeamBranch(Repo, "team/x", "main");
    }

    private static string Git(string folder, params string[] args) => TestServices.Git.Text(folder, args);

    private static void Commit(string folder, string file, string text)
    {
        File.WriteAllText(Path.Combine(folder, file), text);
        Git(folder, "add", ".");
        Git(folder, "commit", "-q", "-m", file);
    }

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

    [Fact]
    public async Task An_accepted_task_says_what_it_changed()
    {
        var task = _git.AddTaskWorktree(Repo, "team/x-1", "team/x");
        Commit(task, "one.txt", "a\nb\n");

        var outcome = await _git.LandAsync(_landing, "team/x-1", "#1", "");

        Assert.Equal(new ChangeCount(1, 2, 0), outcome.Changes);
    }

    [Fact]
    public void Your_branch_merged_into_the_team_branch_stops_on_its_conflicts_and_once_committed_can_be_undone()
    {
        Commit(_landing, "readme.md", "team");
        Commit(Repo, "readme.md", "yours");
        var check = _finish.CanMerge(Repo, "main", "team/x");
        Assert.False(check.Ok);
        Assert.Equal(["readme.md"], check.Files!);

        var started = _finish.StartMerge(_landing, "main", "team/x", "Merge main into team/x");
        Assert.True(started.Conflicts);
        Assert.Null(_finish.MergeCommitted(_landing, started.Before, "main")); // still merging

        File.WriteAllText(Path.Combine(_landing, "readme.md"), "both");
        Git(_landing, "add", "readme.md");
        Git(_landing, "commit", "-q", "--no-edit");
        var commit = _finish.MergeCommitted(_landing, started.Before, "main");
        Assert.NotNull(commit);
        Assert.True(_finish.CanMerge(Repo, "main", "team/x").Ok);

        _finish.UndoMergeCommit(_landing, started.Before, commit!);
        Assert.Equal(started.Before, Git(_landing, "rev-parse", "HEAD"));
        Assert.Equal("team", File.ReadAllText(Path.Combine(_landing, "readme.md")));
    }

    [Fact]
    public void Your_branch_is_not_merged_into_another_branch_checked_out_in_the_teams_folder()
    {
        Commit(_landing, "readme.md", "team");
        Commit(Repo, "readme.md", "yours");
        Git(_landing, "switch", "-q", "-c", "scratch");

        Assert.Throws<TeamRuleException>(() => _finish.StartMerge(_landing, "main", "team/x", "Merge main into team/x"));
        Assert.Equal("team", File.ReadAllText(Path.Combine(_landing, "readme.md")));
    }

    [Fact]
    public void Your_branch_is_not_merged_into_the_team_branch_where_something_is_changed_or_merging()
    {
        Commit(_landing, "readme.md", "team");
        Commit(Repo, "readme.md", "yours");
        File.WriteAllText(Path.Combine(_landing, "loose.txt"), "not committed");

        Assert.Throws<TeamRuleException>(() => _finish.StartMerge(_landing, "main", "team/x", "Merge main into team/x"));
        Assert.Equal("team", File.ReadAllText(Path.Combine(_landing, "readme.md")));
    }

    [Fact]
    public void What_the_team_branch_changed_counts_from_where_it_left_your_branch()
    {
        Commit(_landing, "one.txt", "a\nb\n");
        Commit(_landing, "readme.md", "hello");
        Commit(Repo, "yours.txt", "moved on meanwhile");

        Assert.Equal(new ChangeCount(2, 3, 1), _finish.Changes(Repo, "main", "team/x"));
    }

    [Fact]
    public void The_team_branch_merges_into_your_branch_where_it_is_checked_out_and_undo_puts_it_back()
    {
        Commit(_landing, "one.txt", "one");
        var before = Git(Repo, "rev-parse", "HEAD");
        Assert.True(_finish.CanMerge(Repo, "main", "team/x").Ok);

        var merged = _finish.Merge(Repo, "main", "team/x", "Merge team/x");

        Assert.Equal(before, merged.Before);
        Assert.True(File.Exists(Path.Combine(Repo, "one.txt")));
        Assert.Equal(merged.Commit, Git(Repo, "rev-parse", "HEAD"));
        _finish.UndoMerge(Repo, merged);
        Assert.Equal(before, Git(Repo, "rev-parse", "HEAD"));
        Assert.False(File.Exists(Path.Combine(Repo, "one.txt")));
    }

    [Fact]
    public void Undo_is_refused_once_your_branch_moved_on()
    {
        Commit(_landing, "one.txt", "one");
        var merged = _finish.Merge(Repo, "main", "team/x", "Merge team/x");
        Commit(Repo, "later.txt", "later");

        Assert.Throws<TeamRuleException>(() => _finish.UndoMerge(Repo, merged));
    }

    [Fact]
    public void It_says_why_it_cant_merge_your_branch_isnt_checked_out_or_it_conflicts()
    {
        Commit(_landing, "readme.md", "team's");
        Commit(Repo, "readme.md", "yours");
        Assert.False(_finish.CanMerge(Repo, "main", "team/x").Ok);

        Git(Repo, "checkout", "-q", "-b", "other");
        var why = _finish.CanMerge(Repo, "main", "team/x");
        Assert.False(why.Ok);
        Assert.Contains("other", why.Why, StringComparison.Ordinal);
        Assert.Throws<TeamRuleException>(() => _finish.Merge(Repo, "main", "team/x", "Merge team/x"));
    }

    [Fact]
    public void The_summary_is_committed_on_the_team_branch_in_its_folder()
    {
        _finish.SaveFile(_landing, "docs/team-runs/2026-12-03-x.md", "# x\n", "Team x: summary");

        Assert.Equal("# x\n", File.ReadAllText(Path.Combine(_landing, "docs", "team-runs", "2026-12-03-x.md")).Replace("\r\n", "\n", StringComparison.Ordinal));
        Assert.Contains("docs/team-runs/2026-12-03-x.md", Git(_landing, "show", "--name-only", "--format=", "HEAD"), StringComparison.Ordinal);
        Assert.Empty(Git(_landing, "status", "--porcelain"));
    }

    [Fact]
    public void A_merge_you_have_going_in_your_folder_is_left_alone()
    {
        Commit(_landing, "one.txt", "one");
        Git(Repo, "checkout", "-q", "-b", "side");
        Commit(Repo, "readme.md", "side");
        Git(Repo, "checkout", "-q", "main");
        Commit(Repo, "readme.md", "main");
        Assert.Throws<IOException>(() => Git(Repo, "merge", "side")); // a conflict, yours, half way
        var why = _finish.CanMerge(Repo, "main", "team/x");

        Assert.False(why.Ok);
        Assert.Throws<TeamRuleException>(() => _finish.Merge(Repo, "main", "team/x", "Merge team/x"));
        Assert.NotEmpty(Git(Repo, "rev-parse", "-q", "--verify", "MERGE_HEAD")); // still yours to finish
    }

    [Fact]
    public void Undo_is_refused_on_another_branch_at_the_merge()
    {
        Commit(_landing, "one.txt", "one");
        var merged = _finish.Merge(Repo, "main", "team/x", "Merge team/x");
        Git(Repo, "checkout", "-q", "-b", "copy");

        Assert.Throws<TeamRuleException>(() => _finish.UndoMerge(Repo, merged));
        Assert.Equal(merged.Commit, Git(Repo, "rev-parse", "main"));
    }

    [Fact]
    public void A_conflict_is_told_apart_from_git_failing()
    {
        Commit(_landing, "readme.md", "team's");
        Commit(Repo, "readme.md", "yours");
        Assert.Contains("conflicts", _finish.CanMerge(Repo, "main", "team/x").Why, StringComparison.Ordinal);

        Assert.DoesNotContain("conflicts", _finish.CanMerge(Repo, "main", "team/missing").Why, StringComparison.Ordinal);
    }

    [Fact]
    public void A_folder_with_changes_that_arent_committed_is_told()
    {
        Assert.False(_finish.HasChanges(_landing));
        File.WriteAllText(Path.Combine(_landing, "draft.txt"), "draft");
        Assert.True(_finish.HasChanges(_landing));
    }

    [Fact]
    public void A_task_folder_left_empty_after_its_worktree_went_has_nothing_to_lose()
    {
        var left = Path.Combine(_root, "app.worktrees", "team-x-1"); // Windows keeps the folder while a terminal is in it
        Directory.CreateDirectory(left);

        Assert.False(_finish.HasChanges(left));
    }

    [Fact]
    public void Removing_a_task_folder_left_empty_after_its_worktree_went_just_deletes_it()
    {
        var left = Path.Combine(_root, "app.worktrees", "team-x-1");
        Directory.CreateDirectory(left);

        _git.RemoveWorktree(Repo, left);

        Assert.False(Directory.Exists(left));
    }

    [Fact]
    public void A_leftover_task_folder_with_files_in_it_counts_as_changes_so_it_is_kept_and_named()
    {
        var left = Path.Combine(_root, "app.worktrees", "team-x-1");
        Directory.CreateDirectory(left);
        File.WriteAllText(Path.Combine(left, "notes.txt"), "mine");

        Assert.True(_finish.HasChanges(left));
        _git.RemoveWorktree(Repo, left);
        Assert.True(File.Exists(Path.Combine(left, "notes.txt")));
    }

    [Fact]
    public void An_ignored_file_counts_as_a_change_build_output_doesnt()
    {
        File.WriteAllText(Path.Combine(Repo, ".git", "info", "exclude"), "bin/\n.env\n");
        Directory.CreateDirectory(Path.Combine(_landing, "bin"));
        File.WriteAllText(Path.Combine(_landing, "bin", "app.dll"), "built");
        Assert.False(_finish.HasChanges(_landing));
        File.WriteAllText(Path.Combine(_landing, ".env"), "secret");
        Assert.True(_finish.HasChanges(_landing));
    }

    [Fact]
    public void Saving_the_summary_never_writes_over_a_file_already_there()
    {
        Directory.CreateDirectory(Path.Combine(_landing, "docs"));
        File.WriteAllText(Path.Combine(_landing, "docs", "run.md"), "mine");

        var saved = _finish.SaveFile(_landing, "docs/run.md", "summary", "Team x: summary");

        Assert.Equal("docs/run-2.md", saved);
        Assert.Equal("mine", File.ReadAllText(Path.Combine(_landing, "docs", "run.md")));
        Assert.Equal("summary", File.ReadAllText(Path.Combine(_landing, "docs", "run-2.md")));
    }

    [Theory]
    [InlineData(".env")]
    [InlineData("café.env")] // git quotes such a name unless asked not to
    public void The_merge_wont_write_over_an_ignored_file_of_yours(string name)
    {
        File.WriteAllText(Path.Combine(_landing, name), "theirs");
        Git(_landing, "add", "-f", name);
        Git(_landing, "commit", "-q", "-m", "env");
        File.WriteAllText(Path.Combine(Repo, ".git", "info", "exclude"), "*.env\n");
        File.WriteAllText(Path.Combine(Repo, name), "mine");

        Assert.False(_finish.CanMerge(Repo, "main", "team/x").Ok);
        Assert.Throws<TeamRuleException>(() => _finish.Merge(Repo, "main", "team/x", "Merge team/x"));
        Assert.Equal("mine", File.ReadAllText(Path.Combine(Repo, name)));
    }

    [Theory]
    [InlineData("add", false)]
    [InlineData("add -N", false)]
    [InlineData("add -N", true)] // added with -N, then deleted: git still won't merge
    public void Changes_added_to_git_in_your_folder_but_not_committed_are_named_before_the_merge(string add, bool deleted)
    {
        Commit(_landing, "team.txt", "team's");
        File.WriteAllText(Path.Combine(Repo, "café.txt"), "mine");
        Git(Repo, [.. add.Split(' '), "café.txt"]);
        if (deleted)
        {
            File.Delete(Path.Combine(Repo, "café.txt"));
        }

        var why = _finish.CanMerge(Repo, "main", "team/x");

        Assert.False(why.Ok);
        Assert.Contains("aren't committed (café.txt)", why.Why, StringComparison.Ordinal);
        Assert.Throws<TeamRuleException>(() => _finish.Merge(Repo, "main", "team/x", "Merge team/x"));
    }

    [Fact]
    public void A_file_you_changed_but_didnt_add_doesnt_stop_the_merge()
    {
        Commit(_landing, "team.txt", "team's");
        File.WriteAllText(Path.Combine(Repo, "readme.md"), "edited");

        Assert.True(_finish.CanMerge(Repo, "main", "team/x").Ok);
        _finish.Merge(Repo, "main", "team/x", "Merge team/x");

        Assert.Equal("edited", File.ReadAllText(Path.Combine(Repo, "readme.md")));
    }

    /// <summary>notes.txt on both branches; the team changes its first line, committed.</summary>
    private void TeamChangesTheFirstLine()
    {
        Commit(Repo, "notes.txt", "one\ntwo\nthree\nfour\nfive\nsix\n");
        Git(_landing, "merge", "-q", "main");
        Commit(_landing, "notes.txt", "ONE\ntwo\nthree\nfour\nfive\nsix\n");
    }

    [Fact]
    public void Your_uncommitted_changes_in_a_file_the_merge_changes_are_set_aside_and_put_back()
    {
        TeamChangesTheFirstLine();
        File.WriteAllText(Path.Combine(Repo, "notes.txt"), "one\ntwo\nthree\nfour\nfive\nSIX\n");

        var check = _finish.CanMerge(Repo, "main", "team/x");
        Assert.True(check.Ok);
        Assert.Contains("notes.txt", check.Why, StringComparison.Ordinal);

        _finish.Merge(Repo, "main", "team/x", "Merge team/x");

        Assert.Equal("ONE\ntwo\nthree\nfour\nfive\nSIX\n", File.ReadAllText(Path.Combine(Repo, "notes.txt")).ReplaceLineEndings("\n"));
        Assert.Equal("", Git(Repo, "stash", "list").Trim());
        Assert.Equal("", Git(Repo, "diff", "--cached", "--name-only").Trim());
    }

    [Fact]
    public void Your_uncommitted_changes_that_clash_with_the_merge_undo_it_and_stay_yours()
    {
        TeamChangesTheFirstLine();
        var before = Git(Repo, "rev-parse", "HEAD").Trim();
        File.WriteAllText(Path.Combine(Repo, "notes.txt"), "uno\ntwo\nthree\nfour\nfive\nsix\n");

        var refused = Assert.Throws<TeamRuleException>(() => _finish.Merge(Repo, "main", "team/x", "Merge team/x"));

        Assert.Contains("notes.txt", refused.Message, StringComparison.Ordinal);
        Assert.Equal(before, Git(Repo, "rev-parse", "HEAD").Trim());
        Assert.Equal("uno\ntwo\nthree\nfour\nfive\nsix\n", File.ReadAllText(Path.Combine(Repo, "notes.txt")).ReplaceLineEndings("\n"));
        Assert.Equal("", Git(Repo, "stash", "list").Trim());
    }

    [Fact]
    public void A_file_you_changed_that_the_team_deletes_stops_the_merge_before_it_starts()
    {
        TeamChangesTheFirstLine();
        Git(_landing, "rm", "-q", "notes.txt");
        Git(_landing, "commit", "-q", "-m", "gone");
        var before = Git(Repo, "rev-parse", "HEAD").Trim();
        File.WriteAllText(Path.Combine(Repo, "notes.txt"), "mine\n");

        var check = _finish.CanMerge(Repo, "main", "team/x");

        Assert.False(check.Ok);
        Assert.Contains("deletes notes.txt", check.Why, StringComparison.Ordinal);
        Assert.Throws<TeamRuleException>(() => _finish.Merge(Repo, "main", "team/x", "Merge team/x"));
        Assert.Equal(before, Git(Repo, "rev-parse", "HEAD").Trim());
        Assert.Equal("mine\n", File.ReadAllText(Path.Combine(Repo, "notes.txt")).ReplaceLineEndings("\n"));
    }

    [Fact]
    public void Gits_refusals_are_told_in_our_words_with_the_files()
    {
        // As GitFailure.Reason gives them: the first line, with the files listed under it.
        const string local = "error: Your local changes to the following files would be overwritten by merge: src/a.css, src/b.js";
        const string untracked = "error: The following untracked working tree files would be overwritten by merge: docs/new.md";

        Assert.Equal("Your folder has changes that aren't committed in src/a.css, src/b.js, which the merge changes too: commit them, then Try again.", MergeRefusals.Words(local));
        Assert.Equal("Your folder has files git doesn't track that the merge adds (docs/new.md): move them away, then Try again.", MergeRefusals.Words(untracked));
        Assert.Null(MergeRefusals.Words("fatal: something else"));
    }
}
