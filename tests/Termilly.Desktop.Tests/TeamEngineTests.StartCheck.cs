using System.IO;
using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>The check on the branch a run starts from: nothing is built before it passed or you said what to do.</summary>
public sealed partial class TeamEngineTests
{
    private const string Output = "not ok 12\n# fail 1";

    private TeamRun QuickFix() => _engine.Start(new RunStart(BuiltInTeams.QuickFixId, "Fix the typo", "D:/repo", "", "npm test", Show: false, null));

    private static InboxItem? CheckAsk(TeamRun run) => run.Inbox.SingleOrDefault(i => i.Kind == InboxKinds.Check && i.Answer is null);

    [Fact]
    public void The_check_runs_once_on_the_starting_branch_while_the_plan_is_made()
    {
        var run = Start();

        Assert.Equal(["npm run check in D:/repo.worktrees/landing"], _git.StartChecked);
        Assert.Equal(StartCheckStates.Passed, run.StartCheck!.State);
        Assert.Equal(RunStates.Planning, run.State);
    }

    [Fact]
    public void Without_a_check_nothing_runs_and_nothing_waits()
    {
        _git.StartSays = Output;

        var run = _engine.Start(new RunStart(BuiltInTeams.QuickFixId, "Fix the typo", "D:/repo", "", "", Show: false, null));

        Assert.Null(run.StartCheck);
        Assert.Empty(_git.StartChecked);
        Assert.Equal(TeamTaskStates.Working, run.Tasks[0].State);
    }

    [Fact]
    public void Tasks_wait_for_the_check_and_start_when_it_passes()
    {
        _git.HoldStart = new TaskCompletionSource<string?>();
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        Assert.Single(_terms.Opened); // the Orchestrator

        _git.HoldStart.SetResult(null);
        WaitFor(() => _terms.Opened.Count == 3);

        Assert.Equal(TeamTaskStates.Working, run.Tasks[0].State);
        Assert.Null(CheckAsk(run));
    }

    private static void WaitFor(Func<bool> done) => Assert.True(SpinWait.SpinUntil(done, TimeSpan.FromSeconds(10)));

    [Fact]
    public async Task A_failed_check_is_the_plans_question_and_Fix_it_first_goes_before_the_others()
    {
        _git.StartSays = Output;
        var run = Planned();
        Assert.Equal(InboxKinds.Plan, Assert.Single(_view.Asked).Kind);
        Assert.Equal(Output, run.StartCheck!.Said);

        _engine.ApprovePlan(run.Id, check: CheckChoices.FixFirst);

        Assert.Equal([4, 1, 2, 3], run.Tasks.Select(t => t.Number));
        var fix = run.Tasks[0];
        Assert.Equal(TeamTaskStates.Working, fix.State);
        Assert.Contains("# fail 1", fix.Details);
        Assert.Equal([4], run.Tasks[1].After);
        Assert.Equal([4], run.Tasks[2].After);
        Assert.Equal([1], run.Tasks[3].After);
        Assert.All(run.Tasks.Skip(1), t => Assert.Equal(TeamTaskStates.Planned, t.State));
        Assert.Contains(run.Messages, m => m.Text == "The check already failed on main. #4 fixes it first.");
        Assert.Null(CheckAsk(run));

        Build(run, 4, "3f9c2d1");
        await _engine.LandAsync(run.Id, 4);
        Assert.Equal([TeamTaskStates.Landed, TeamTaskStates.Working, TeamTaskStates.Working, TeamTaskStates.Planned], run.Tasks.Select(t => t.State));
    }

    [Fact]
    public void Run_without_the_check_leaves_the_Reviewer()
    {
        _git.StartSays = Output;
        var run = Planned();

        _engine.ApprovePlan(run.Id, check: CheckChoices.Without);

        Assert.Equal("", run.Check);
        Assert.Equal(3, run.Tasks.Count);
        Assert.Equal(TeamTaskStates.Working, run.Tasks[0].State);
    }

    [Fact]
    public void A_plan_approved_before_the_check_failed_asks_you_then()
    {
        _git.StartSays = Output;
        var run = Planned();

        _engine.ApprovePlan(run.Id);

        Assert.NotNull(CheckAsk(run));
        Assert.Single(_terms.Opened);
    }

    [Fact]
    public void A_team_with_no_plan_to_approve_asks_once_and_goes_on_with_your_answer()
    {
        _git.StartSays = Output;
        var run = QuickFix();

        var ask = CheckAsk(run)!;
        Assert.Equal("The check already fails on main, before the team changed anything.", ask.Text);
        Assert.Equal(CheckChoices.All, ask.Choices);
        Assert.Empty(_terms.Opened);
        _engine.Pause(run.Id, true);
        _engine.Pause(run.Id, false);
        Assert.Single(run.Inbox);
        Assert.Throws<TeamRuleException>(() => _engine.Answer(run.Id, ask.Id, "Whatever"));
        Assert.NotNull(CheckAsk(run));

        _engine.Answer(run.Id, ask.Id, CheckChoices.FixFirst);

        Assert.Equal([2, 1], run.Tasks.Select(t => t.Number));
        Assert.Equal(2, Assert.Single(run.Members, m => m.Task is not null).Task);
    }

    [Fact]
    public void Check_again_runs_it_again_and_takes_the_question_away()
    {
        _git.StartSays = Output;
        var run = QuickFix();
        _git.StartSays = null;

        _engine.CheckAgain(run.Id);

        Assert.Equal(2, _git.StartChecked.Count);
        Assert.Null(CheckAsk(run));
        Assert.Equal(TeamTaskStates.Working, run.Tasks[0].State);
        Assert.Throws<TeamRuleException>(() => _engine.CheckAgain(run.Id));
    }

    [Fact]
    public void Aborting_stops_the_check_before_its_folder_goes()
    {
        _git.HoldStart = new TaskCompletionSource<string?>();
        var run = Start();

        _engine.Abort(run.Id);

        Assert.True(_git.StartStop.IsCancellationRequested);
        Assert.Contains(run.LandingFolder, _git.Removed);
        Assert.Empty(_engine.Runs());
    }

    [Fact]
    public void A_check_that_ends_while_the_run_is_closed_asks_when_it_is_resumed()
    {
        _git.HoldStart = new TaskCompletionSource<string?>();
        var run = QuickFix();
        _engine.CloseForNow(run.Id);

        _git.HoldStart.SetResult(Output);
        WaitFor(() => run.StartCheck!.State == StartCheckStates.Failed);
        Assert.Null(CheckAsk(run));

        _engine.Resume(run.Id);
        Assert.NotNull(CheckAsk(run));
    }

    [Fact]
    public void A_restart_runs_a_check_it_cut_off_again()
    {
        _git.HoldStart = new TaskCompletionSource<string?>();
        QuickFix();
        _git.HoldStart = null;
        var again = new TeamEngine(_teams, _runs, _terms, _git, _view, _todo, _clock, _finish, _background, _files, TeamDefaults.Ours);

        again.AfterRestart();

        Assert.Equal(2, _git.StartChecked.Count);
        Assert.Equal(TeamTaskStates.Working, _engine.Runs()[0].Tasks[0].State);
    }

    [Fact]
    public void A_task_that_breaks_a_check_that_passed_is_said_to_have()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.SetAutoAccept(run.Id, true);
        _git.Next = new LandOutcome(false, "The check failed", CheckFailed: true);

        Build(run, 1, "3f9c2d1");
        Assert.True(run.Tasks[0].BrokeCheck);

        _git.Next = new LandOutcome(false, "It doesn't merge");
        Build(run, 2, "3f9c2d2");
        Assert.False(run.Tasks[1].BrokeCheck);
        Assert.NotNull(run.Tasks[1].NotByItself);
    }

    [Fact]
    public void A_run_saved_before_the_check_ran_first_goes_on_as_it_was()
    {
        var old = System.Text.Json.JsonSerializer.Deserialize<TeamRun>("""{ "id": "r1", "check": "npm test", "state": "running" }""", TeamJson.Options)!;

        Assert.Null(old.StartCheck);
        Assert.Empty(old.Limits);
        Assert.Equal("npm test", old.Check);
    }

    [Fact]
    public void A_first_task_that_cannot_start_after_the_check_pauses_the_run_and_asks_you()
    {
        _git.HoldStart = new TaskCompletionSource<string?>();
        var run = QuickFix();
        _git.AddThrows = new IOException("no space left.");

        _git.HoldStart.SetResult(null);
        WaitFor(() => run.State == RunStates.Paused);
        WaitFor(() => _view.Asked.Count == 1);

        Assert.Contains("no space left", _view.Asked[0].Text);
        _git.AddThrows = null;
        _engine.Pause(run.Id, false);
        Assert.Equal(TeamTaskStates.Working, run.Tasks[0].State);
    }
}
