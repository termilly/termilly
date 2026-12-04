using System.IO;
using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>
/// How a run ends (research/mockups/team-finish): every task accepted, the Orchestrator's summary with Termilly's
/// numbers, then Finish the run, which does what you ticked step by step and stays on the page until you close it.
/// </summary>
public sealed partial class TeamEngineTests
{
    private sealed class Finisher : ITeamFinish
    {
        public List<string> Log { get; } = [];
        public MergeCheck Check { get; set; } = new(true, "");
        /// <summary>The merge fails with this, when set.</summary>
        public Exception? MergeThrows { get; set; }
        public string? Saved { get; private set; }
        public ChangeCount Changes(string folder, string from, string to) => new(9, 300, 9);
        /// <summary>Folders with changes that aren't committed.</summary>
        public HashSet<string> Dirty { get; } = [];
        public bool HasChanges(string folder) => Dirty.Contains(folder);
        public MergeCheck CanMerge(string repo, string baseBranch, string teamBranch) => Check;
        public MergeResult Merge(string repo, string baseBranch, string teamBranch, string message)
        {
            Log.Add($"merge {teamBranch} into {baseBranch} in {repo}");
            return MergeThrows is { } e ? throw e : new MergeResult(baseBranch, "before1", "merge1");
        }
        public void UndoMerge(string repo, MergeResult merge) => Log.Add($"undo {merge.Commit} to {merge.Before}");
        /// <summary>Your branch merged into the team branch stops on conflicts, unless this says it went in clean.</summary>
        public bool MergesClean { get; set; }
        /// <summary>The merge commit made in the team's folder once you committed it; null while it isn't.</summary>
        public string? Committed { get; set; }
        public TeamMergeStarted StartMerge(string landing, string baseBranch, string teamBranch, string message)
        {
            Log.Add($"merge {baseBranch} into the team branch in {landing}");
            return new TeamMergeStarted("team-before", Conflicts: !MergesClean);
        }
        public string? MergeCommitted(string landing, string before, string baseBranch) => Committed;
        public void UndoMergeCommit(string landing, string before, string commit) => Log.Add($"undo {commit} to {before} in {landing}");
        public string SaveFile(string worktree, string path, string text, string message)
        {
            Log.Add($"save {path}");
            Saved = text;
            return path;
        }
        public PullRequestMade PullRequest(string worktree, string baseBranch, string title, string body)
        {
            Log.Add($"pr into {baseBranch}: {title}");
            return new PullRequestMade(128, "https://github.com/o/r/pull/128");
        }
    }

    private readonly Finisher _finish = new();
    private const string EveryTask = "Every task is accepted";

    /// <summary>A one-task run with its task accepted and the Orchestrator's summary in.</summary>
    private async Task<TeamRun> Summed(bool met = true)
    {
        var run = Start();
        var orch = Opened(run, "p-orch");
        _engine.ProposePlan(orch, [new("Export one page", "", [], false)], "");
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, "abc1234", "done", "");
        _engine.MemberOpened(run.Id, "reviewer", "p-rev");
        _engine.Review("p-rev", "abc1234", true, "");
        _git.Next = new LandOutcome(true, "", "m1", Changes: new ChangeCount(3, 142, 3));
        await _engine.LandAsync(run.Id, 1);
        _engine.Done(orch, "Pages export as Markdown", met, [new TaskNote(1, "A page is written out as a Markdown file.")], ["Pictures aren't copied."]);
        return run;
    }

    /// <summary>A summed run whose team branch conflicts with yours, merged into it in the team's folder and committed there.</summary>
    private async Task<TeamRun> Resolved(string? checkSays)
    {
        _finish.Check = new MergeCheck(false, "It conflicts with main", ["a.css"]);
        var run = await Summed();
        _engine.ResolveConflicts(run.Id);
        _finish.Committed = "merge2";
        _git.CheckSays = checkSays;
        _finish.Check = new MergeCheck(true, "");
        await _engine.MergeCommittedAsync(run.Id);
        return run;
    }

    [Fact]
    public async Task Resolve_conflicts_merges_your_branch_into_the_team_branch_in_the_teams_folder()
    {
        _finish.Check = new MergeCheck(false, "It conflicts with main", ["a.css"]);
        var run = await Summed();
        Assert.Equal(["a.css"], run.Summary!.Merge!.Files!);

        _engine.ResolveConflicts(run.Id);

        Assert.Equal(["merge main into the team branch in " + run.LandingFolder], _finish.Log);
        Assert.Equal("team-before", run.Resolve?.Before);
        Assert.Null(run.Resolve?.Commit);
        // Not yet committed in the Git window: there's nothing to check, and it doesn't merge into yours unchecked.
        await Assert.ThrowsAsync<TeamRuleException>(() => _engine.MergeCommittedAsync(run.Id));
        await Assert.ThrowsAsync<TeamRuleException>(() => _engine.FinishAsync(run.Id, Choice()));
        Assert.Null(run.Finish);
    }

    [Fact]
    public async Task Resolve_conflicts_is_only_for_a_summary_whose_merge_conflicts()
    {
        var run = await Summed();
        Assert.Throws<TeamRuleException>(() => _engine.ResolveConflicts(run.Id));
        Assert.Empty(_finish.Log);
    }

    [Fact]
    public async Task Once_the_merge_is_committed_the_check_runs_and_passing_it_merges_into_your_branch()
    {
        var run = await Resolved(checkSays: null);

        Assert.Equal(["npm run check in " + run.LandingFolder], _git.Checked);
        Assert.Equal("merge2", run.Resolve?.Commit);
        Assert.Null(run.Resolve?.CheckFailed);
        Assert.True(run.Summary!.Merge!.Ok);
        await _engine.FinishAsync(run.Id, Choice());
        Assert.Equal(FinishStepStates.Done, run.Finish!.Steps[0].State);
    }

    [Fact]
    public async Task A_failed_check_after_the_merge_commit_keeps_Merge_off_until_the_merge_commit_is_undone()
    {
        var run = await Resolved(checkSays: "2 tests failed");

        Assert.Equal("2 tests failed", run.Resolve?.CheckFailed);
        Assert.False(run.Summary!.Merge!.Ok);
        await Assert.ThrowsAsync<TeamRuleException>(() => _engine.FinishAsync(run.Id, Choice()));
        Assert.Null(run.Finish);

        _finish.Check = new MergeCheck(false, "It conflicts with main", ["a.css"]);
        _engine.UndoMergeCommit(run.Id);

        Assert.Contains("undo merge2 to team-before in " + run.LandingFolder, _finish.Log);
        Assert.Null(run.Resolve);
        Assert.Equal(["a.css"], run.Summary!.Merge!.Files!);
    }

    private static FinishChoice Choice(string changes = FinishChanges.Merge, bool worktrees = true, bool todo = true, bool save = false) =>
        new(changes, worktrees, todo, save);

    [Fact]
    public async Task An_accepted_task_keeps_what_it_changed_and_says_accepted()
    {
        var run = await Summed();

        Assert.Equal(new ChangeCount(3, 142, 3), run.Tasks[0].Changes);
        Assert.Contains(run.Messages, m => m.Text == "#1 accepted");
        // Typed now, or when the Orchestrator's turn ends.
        Assert.True(_terms.Typed.Any(t => t.Text.Contains(EveryTask, StringComparison.Ordinal)) || run.Pending.Any(p => p.Text.Contains(EveryTask, StringComparison.Ordinal)));
    }

    [Fact]
    public async Task The_Orchestrators_summary_is_kept_with_Termillys_numbers_and_asks_you_to_finish()
    {
        var run = await Summed();

        var summary = Assert.IsType<RunSummary>(run.Summary);
        Assert.True(summary.Met);
        Assert.Equal("Pages export as Markdown", summary.Text);
        Assert.Equal("A page is written out as a Markdown file.", Assert.Single(summary.Tasks).Says);
        Assert.Equal(["Pictures aren't copied."], summary.Noticed);
        Assert.Equal(new ChangeCount(9, 300, 9), summary.Total);
        Assert.True(summary.Merge?.Ok);
        Assert.Equal(_clock.Now, run.CheckedAt);
        Assert.Equal(InboxKinds.Goal, _view.Asked[^1].Kind);
    }

    [Fact]
    public async Task Finish_the_run_merges_ticks_To_do_removes_the_worktrees_in_that_order_and_stays_until_closed()
    {
        var run = await Summed();

        await _engine.FinishAsync(run.Id, Choice());

        Assert.Equal(["merge " + run.TeamBranch + " into main in D:/repo"], _finish.Log);
        var finish = Assert.IsType<RunFinish>(run.Finish);
        Assert.True(finish.Ended);
        Assert.Equal([FinishStepKinds.Merge, FinishStepKinds.Todo, FinishStepKinds.Worktrees], finish.Steps.Select(s => s.Kind));
        Assert.All(finish.Steps, s => Assert.Equal(FinishStepStates.Done, s.State));
        Assert.Equal("Merged into main", finish.Steps[0].Text);
        Assert.Contains(run.LandingFolder, _git.Removed);
        Assert.Contains("done todo1", _todo.ByTask);
        Assert.Contains("p-orch", _terms.Closed);
        Assert.Equal(RunStates.Finished, run.State);
        Assert.All(run.Inbox.Where(i => i.Kind == InboxKinds.Goal), i => Assert.NotNull(i.Answer));

        _engine.CloseRun(run.Id);

        Assert.Equal(RunStates.Done, run.State);
    }

    [Fact]
    public async Task Keeping_the_branch_with_nothing_ticked_merges_nothing_and_leaves_To_do_and_the_worktree()
    {
        var run = await Summed();

        await _engine.FinishAsync(run.Id, Choice(FinishChanges.Keep, worktrees: false, todo: false));

        Assert.Empty(_finish.Log);
        Assert.Equal([FinishStepKinds.Keep], run.Finish!.Steps.Select(s => s.Kind));
        Assert.DoesNotContain("done todo1", _todo.ByTask);
        Assert.DoesNotContain(run.LandingFolder, _git.Removed);
    }

    [Fact]
    public async Task The_summary_is_saved_in_the_repository_before_the_merge_so_it_goes_with_it()
    {
        var run = await Summed();

        await _engine.FinishAsync(run.Id, Choice(save: true));

        Assert.StartsWith("save docs/team-runs/2026-11-29-", _finish.Log[0], StringComparison.Ordinal);
        Assert.StartsWith("merge ", _finish.Log[1], StringComparison.Ordinal);
        Assert.Contains("Notepad pages can be saved as Markdown files", _finish.Saved);
        Assert.Contains("A page is written out as a Markdown file.", _finish.Saved);
    }

    [Fact]
    public async Task A_pull_request_takes_the_summary_as_its_description()
    {
        var run = await Summed();

        await _engine.FinishAsync(run.Id, Choice(FinishChanges.PullRequest));

        Assert.Equal("pr into main: " + run.Name, _finish.Log[0]);
        Assert.Equal(128, run.Finish!.PullRequest);
        Assert.Equal("Opened pull request #128", run.Finish.Steps[0].Text);
    }

    [Fact]
    public async Task A_merge_that_fails_stops_there_says_why_and_leaves_the_rest_undone()
    {
        var run = await Summed();
        _finish.MergeThrows = new IOException("CONFLICT (content): Merge conflict in notepad.js");

        await _engine.FinishAsync(run.Id, Choice());

        var steps = run.Finish!.Steps;
        Assert.Equal(FinishStepStates.Failed, steps[0].State);
        Assert.Contains("Merge conflict", steps[0].Detail, StringComparison.Ordinal);
        Assert.All(steps.Skip(1), s => Assert.Equal(FinishStepStates.Skipped, s.State));
        Assert.DoesNotContain("done todo1", _todo.ByTask);
        Assert.True(run.Finish.Ended);
    }

    [Fact]
    public async Task Undo_the_merge_puts_your_branch_back_once()
    {
        var run = await Summed();
        await _engine.FinishAsync(run.Id, Choice());

        _engine.UndoMerge(run.Id);

        Assert.Equal("undo merge1 to before1", _finish.Log[^1]);
        Assert.True(run.Finish!.Undone);
        Assert.Throws<TeamRuleException>(() => _engine.UndoMerge(run.Id));
    }

    [Fact]
    public async Task A_run_finishes_once_and_only_with_its_summary()
    {
        var run = Start();
        await Assert.ThrowsAsync<TeamRuleException>(() => _engine.FinishAsync(run.Id, Choice()));

        var summed = await SummedAgain();
        await _engine.FinishAsync(summed.Id, Choice());
        await Assert.ThrowsAsync<TeamRuleException>(() => _engine.FinishAsync(summed.Id, Choice()));
    }

    /// <summary>A second summed run, after the first one's To do task was used.</summary>
    private async Task<TeamRun> SummedAgain()
    {
        _engine.Delete(_engine.Runs()[0].Id);
        return await Summed();
    }

    [Fact]
    public async Task A_finished_run_left_open_is_closed_when_Termilly_starts_again_and_wakes_no_one()
    {
        var run = await Summed();
        await _engine.FinishAsync(run.Id, Choice(FinishChanges.Keep));
        _terms.Opened.Clear();

        _engine.AfterRestart();

        Assert.Equal(RunStates.Done, run.State);
        Assert.Empty(_terms.Opened);
    }

    [Fact]
    public async Task A_run_the_Orchestrator_says_isnt_met_still_gets_its_summary()
    {
        var run = await Summed(met: false);

        Assert.False(run.Summary!.Met);
    }

    [Fact]
    public void The_summary_as_Markdown_says_the_goal_what_each_task_did_and_what_was_noticed()
    {
        var run = new TeamRun
        {
            Name = "Notepad export", Goal = "Pages export as Markdown", TeamBranch = "team/notepad-export", Check = "npm test",
            Team = BuiltInTeams.All[0], Started = new DateTimeOffset(2026, 12, 3, 14, 2, 0, TimeSpan.Zero),
            Tasks = [new RunTask { Number = 1, Title = "Export a page", Commit = "c19a0021", State = TeamTaskStates.Landed, Changes = new ChangeCount(3, 142, 3) }],
            Summary = new RunSummary(true, "All done", [new TaskNote(1, "A page is written out.")], ["Pictures aren't copied."], new ChangeCount(3, 142, 3), null,
                new DateTimeOffset(2026, 12, 3, 15, 10, 0, TimeSpan.Zero)),
        };

        var text = SummaryMarkdown.Of(run);

        Assert.StartsWith("# Notepad export", text, StringComparison.Ordinal);
        Assert.Contains("Pages export as Markdown", text, StringComparison.Ordinal);
        Assert.Contains("#1 Export a page: A page is written out. (3 files, +142 -3, c19a002)", text, StringComparison.Ordinal);
        Assert.Contains("- Pictures aren't copied.", text, StringComparison.Ordinal);
        Assert.Contains("`npm test`", text, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_worktree_with_changes_that_arent_committed_is_kept_and_named()
    {
        var run = await Summed();
        _finish.Dirty.Add(run.LandingFolder);

        await _engine.FinishAsync(run.Id, Choice(FinishChanges.Keep));

        Assert.DoesNotContain(run.LandingFolder, _git.Removed);
        var step = run.Finish!.Steps[^1];
        Assert.Equal(FinishStepStates.Done, step.State);
        Assert.Contains(run.LandingFolder, step.Detail, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_finish_whose_first_step_failed_can_be_tried_again_from_the_choices()
    {
        var run = await Summed();
        _finish.MergeThrows = new IOException("Your local changes would be overwritten by merge");
        await _engine.FinishAsync(run.Id, Choice());

        _engine.FinishAgain(run.Id);

        Assert.Null(run.Finish);
        _finish.MergeThrows = null;
        await _engine.FinishAsync(run.Id, Choice());
        Assert.All(run.Finish!.Steps, s => Assert.Equal(FinishStepStates.Done, s.State));
    }

    [Fact]
    public async Task Close_the_run_tries_its_worktrees_again_when_the_finish_removed_them_and_leaves_them_when_it_didnt()
    {
        // The finish removes them right after closing the members' terminals; a folder one of them was still in is left
        // empty, and goes once you close the run, its terminals long gone.
        var run = await Summed();
        await _engine.FinishAsync(run.Id, Choice());
        _git.Removed.Clear();

        _engine.CloseRun(run.Id);

        // Only folders left behind empty: a worktree the finish kept (changes in it) is never removed here.
        Assert.Contains(run.LandingFolder, _git.Leftovers);
        Assert.Empty(_git.Removed);

        var kept = await Summed();
        await _engine.FinishAsync(kept.Id, Choice(FinishChanges.Keep, worktrees: false, todo: false));
        _git.Leftovers.Clear();
        _git.Removed.Clear();
        _engine.CloseRun(kept.Id);
        Assert.Empty(_git.Leftovers);
        Assert.Empty(_git.Removed);
    }

    [Fact]
    public async Task A_finished_run_closed_by_a_restart_tries_its_leftover_folders_too()
    {
        var run = await Summed();
        await _engine.FinishAsync(run.Id, Choice());
        _git.Removed.Clear();

        _engine.AfterRestart();

        Assert.Equal(RunStates.Done, run.State);
        Assert.Contains(run.LandingFolder, _git.Leftovers);
        Assert.Empty(_git.Removed);
    }

    [Fact]
    public async Task Close_the_run_still_closes_it_when_a_worktree_folder_is_still_in_use()
    {
        var run = await Summed();
        await _engine.FinishAsync(run.Id, Choice());
        _git.RemoveThrows = new IOException("in use");

        _engine.CloseRun(run.Id);

        Assert.Equal(RunStates.Done, run.State);
    }

    [Fact]
    public async Task A_finish_that_got_past_a_step_isnt_tried_again()
    {
        var run = await Summed();
        _git.RemoveThrows = new IOException("in use");
        await _engine.FinishAsync(run.Id, Choice());

        Assert.Throws<TeamRuleException>(() => _engine.FinishAgain(run.Id));
    }

    [Fact]
    public async Task A_failed_finish_stays_after_a_restart_until_you_close_it()
    {
        var run = await Summed();
        _finish.MergeThrows = new IOException("conflict");
        await _engine.FinishAsync(run.Id, Choice());

        _engine.AfterRestart();

        Assert.Equal(RunStates.Finished, run.State);
    }

    [Fact]
    public async Task A_run_cant_be_deleted_while_it_finishes()
    {
        var run = await Summed();
        run.Finish = new RunFinish { Choice = Choice(), Steps = [new FinishStep { Kind = FinishStepKinds.Merge }] };

        Assert.Throws<TeamRuleException>(() => _engine.Delete(run.Id));
    }

    [Fact]
    public async Task A_run_that_waited_to_close_its_goal_before_summaries_gets_one_when_Termilly_starts()
    {
        var run = await Summed();
        run.Summary = null; // saved by a Termilly from before summaries, its Close the goal waiting

        _engine.AfterRestart();

        Assert.Equal("Pages export as Markdown", run.Summary?.Text);
    }

    [Fact]
    public void Deleting_a_run_that_isnt_finished_gives_its_To_do_task_back()
    {
        var run = Start();

        _engine.Delete(run.Id);

        Assert.Contains("release todo1", _todo.ByTask);
    }

    [Fact]
    public async Task Deleting_a_finished_run_leaves_its_To_do_task_as_the_finish_left_it()
    {
        var run = await Summed();
        await _engine.FinishAsync(run.Id, Choice(todo: false));

        _engine.Delete(run.Id);

        Assert.DoesNotContain("release todo1", _todo.ByTask);
    }
}
