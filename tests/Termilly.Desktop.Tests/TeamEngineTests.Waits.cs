using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>A run never waits in silence: a background command that goes on, and what waits on you, are told of again.</summary>
public sealed partial class TeamEngineTests
{
    [Fact]
    public void A_builder_that_only_started_is_not_asked_for_its_report()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.AgentState("p-b1", AgentStates.Idle, "s-b1", null); // its agent is up; its brief is its first prompt
        _engine.AgentState("p-b1", AgentStates.Idle, "s-b1", null);
        Assert.DoesNotContain(_terms.Typed, t => t.Pane == "p-b1");
        Assert.False(run.Tasks[0].Reminded);

        _engine.AgentState("p-b1", AgentStates.Working, "s-b1", null);
        _engine.AgentState("p-b1", AgentStates.Done, "s-b1", null);
        Assert.Contains("has no report yet", Assert.Single(_terms.Typed, t => t.Pane == "p-b1").Text);
        Assert.DoesNotContain(run.Inbox, i => i.Kind == InboxKinds.NoReport);

        _engine.AgentState("p-b1", AgentStates.Working, "s-b1", null);
        _engine.AgentState("p-b1", AgentStates.Done, "s-b1", null);
        Assert.Single(run.Inbox, i => i.Kind == InboxKinds.NoReport);
    }

    [Fact]
    public void A_compaction_in_the_middle_of_a_turn_asks_for_no_report()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.AgentState("p-b1", AgentStates.Working, "s-b1", null);
        _engine.AgentState("p-b1", AgentStates.Idle, "s-b1", null); // its session starts again, compacted
        Assert.DoesNotContain(_terms.Typed, t => t.Pane == "p-b1");
        Assert.False(run.Tasks[0].Reminded);
    }

    [Fact]
    public void What_waits_for_a_member_is_typed_as_it_starts()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        run.Pending.Add(new PendingLine("b1", "Use tabs"));
        _engine.AgentState("p-b1", AgentStates.Idle, "s-b1", null);
        Assert.Equal("Use tabs", Assert.Single(_terms.Typed, t => t.Pane == "p-b1").Text);
    }

    /// <summary>A run whose first builder ended its turn while its background command runs.</summary>
    private TeamRun WaitingOnBackground()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _view.Asked.Clear();
        _background.Running.Add("p-b1");
        _engine.AgentState("p-b1", "working", "s1", null);
        _engine.AgentState("p-b1", "done", "s1", null);
        return run;
    }

    private void Later(TimeSpan time)
    {
        _clock.Now += time;
        _engine.Tick();
    }

    private int Nudges() => _terms.Typed.Count(t => t.Pane == "p-b1" && t.Text.Contains("background command"));

    /// <summary>The builder looks at its command and goes on waiting for it.</summary>
    private void LooksAndWaits()
    {
        _engine.AgentState("p-b1", "working", "s1", null);
        _engine.AgentState("p-b1", "done", "s1", null);
    }

    [Fact]
    public void A_builder_waiting_long_on_a_background_command_is_nudged_then_you_are_asked()
    {
        WaitingOnBackground();

        Later(TeamEngine.RemindAfter);
        Assert.Equal(1, Nudges());
        Assert.Empty(_view.Asked);
        LooksAndWaits();
        _engine.Tick();
        Assert.Equal(1, Nudges());

        Later(TeamEngine.RemindAfter);
        var asked = Assert.Single(_view.Asked);
        Assert.Equal(InboxKinds.NoReport, asked.Kind);
        Assert.Contains("20 minutes", asked.Text);
        Assert.Equal(1, Nudges());
    }

    [Fact]
    public void The_next_background_command_has_its_own_wait()
    {
        WaitingOnBackground();
        Later(TeamEngine.RemindAfter);

        _background.Running.Clear(); // it ended, which wakes the builder; then it starts another
        _engine.AgentState("p-b1", "working", "s1", null);
        _background.Running.Add("p-b1");
        _engine.AgentState("p-b1", "done", "s1", null);
        Later(TeamEngine.RemindAfter);

        Assert.Equal(2, Nudges());
        Assert.Empty(_view.Asked);
    }

    [Fact]
    public void A_wait_that_is_over_takes_back_what_it_asked_you()
    {
        var run = WaitingOnBackground();
        Later(TeamEngine.RemindAfter);
        Later(TeamEngine.RemindAfter);
        Assert.Single(_view.Asked);

        _background.Running.Clear();
        _engine.AgentState("p-b1", "working", "s1", null);

        Assert.DoesNotContain(run.Inbox, i => i is { Kind: InboxKinds.NoReport, Answer: null });
    }

    [Fact]
    public void A_command_that_ended_without_waking_its_builder_ends_the_wait_too()
    {
        var run = WaitingOnBackground();
        Later(TeamEngine.RemindAfter);
        Later(TeamEngine.RemindAfter);

        _background.Running.Clear();
        _engine.Tick();

        Assert.DoesNotContain(run.Inbox, i => i is { Kind: InboxKinds.NoReport, Answer: null });
        Assert.Null(run.Members.Single(m => m.Id == "b1").BackgroundSince);
    }

    [Fact]
    public void You_are_asked_once_about_one_long_command()
    {
        var run = WaitingOnBackground();
        Later(TeamEngine.RemindAfter);
        Later(TeamEngine.RemindAfter);
        _engine.Answer(run.Id, Assert.Single(_view.Asked).Id, "It takes an hour, wait on");
        LooksAndWaits();

        Later(TeamEngine.RemindAfter);
        Later(TeamEngine.RemindAfter);

        Assert.Single(_view.Asked);
    }

    [Fact]
    public void After_the_computer_slept_each_step_still_has_its_ten_minutes()
    {
        WaitingOnBackground();
        Later(TimeSpan.FromHours(8));
        Assert.Equal(1, Nudges());
        Later(TimeSpan.FromSeconds(30));
        Assert.Empty(_view.Asked);

        Later(TimeSpan.FromHours(8));
        Assert.Single(_view.Asked);
        Later(TimeSpan.FromHours(8));
        Later(TimeSpan.FromSeconds(30));
        Assert.Single(_view.AskedAgain);
    }

    [Fact]
    public void An_unanswered_question_from_before_this_was_kept_is_told_again_too()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        run.Inbox.Add(new InboxItem { Id = "old", Kind = InboxKinds.Question, Task = 1, At = _clock.Now });

        Later(TeamEngine.RemindAfter);

        Assert.Equal("old", Assert.Single(_view.AskedAgain).Id);
    }

    [Fact]
    public void An_Orchestrator_with_an_open_permission_prompt_gets_no_reminder_typed_into_it()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.AgentState("p-orch", "done", "so", null);
        run.Pending.Add(new PendingLine("orchestrator", "A note"));
        _engine.AgentState("p-orch", "needs-input", "so", null);
        var typed = _terms.Typed.Count(t => t.Pane == "p-orch");

        Later(TeamEngine.RemindAfter);

        Assert.Equal(typed, _terms.Typed.Count(t => t.Pane == "p-orch"));
    }

    [Theory]
    [InlineData(TeamEngine.Outcomes.Done)]
    [InlineData(TeamEngine.Outcomes.Blocked)]
    public void A_report_takes_back_that_there_was_none(string outcome)
    {
        var run = WaitingOnBackground();
        Later(TeamEngine.RemindAfter);
        Later(TeamEngine.RemindAfter);

        _engine.Report("p-b1", outcome, "3f9c2d1", "writer", "Which format?");

        Assert.DoesNotContain(run.Inbox, i => i is { Kind: InboxKinds.NoReport, Answer: null });
    }

    [Fact]
    public void A_builder_opened_again_waits_on_nothing_and_asks_nothing()
    {
        var run = WaitingOnBackground();
        Later(TeamEngine.RemindAfter);
        Later(TeamEngine.RemindAfter);

        _engine.MemberOpened(run.Id, "b1", "p-b1-again");

        Assert.DoesNotContain(run.Inbox, i => i is { Kind: InboxKinds.NoReport, Answer: null });
    }

    [Fact]
    public void A_paused_runs_builder_is_left_to_wait()
    {
        var run = WaitingOnBackground();
        _engine.Pause(run.Id, paused: true);

        Later(TeamEngine.RemindAfter);

        Assert.Equal(0, Nudges());
    }

    [Fact]
    public void A_permission_prompt_nobody_answers_is_told_again_three_times()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.AgentState("p-b1", "needs-input", "s1", null);

        Later(TeamEngine.RemindAfter - TimeSpan.FromSeconds(1));
        Assert.Empty(_view.StillAsking);
        Later(TimeSpan.FromSeconds(1));
        Assert.Equal(["p-b1"], _view.StillAsking);
        for (var i = 0; i < 5; i++)
        {
            Later(TeamEngine.RemindAfter);
        }
        Assert.Equal(3, _view.StillAsking.Count);
        Assert.DoesNotContain(_terms.Typed, t => t.Pane == "p-b1"); // typing would answer the prompt
    }

    [Fact]
    public void An_answered_permission_prompt_is_not_told_again()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.AgentState("p-b1", "needs-input", "s1", null);
        _engine.AgentState("p-b1", "working", "s1", null);

        Later(TeamEngine.RemindAfter);

        Assert.Empty(_view.StillAsking);
    }

    [Fact]
    public void A_question_you_do_not_answer_is_told_again_and_an_answered_one_is_not()
    {
        WaitingOnBackground();
        Later(TeamEngine.RemindAfter);
        Later(TeamEngine.RemindAfter);
        var asked = Assert.Single(_view.Asked);
        Assert.Empty(_view.AskedAgain);

        Later(TeamEngine.RemindAfter);
        Assert.Same(asked, Assert.Single(_view.AskedAgain));
        Assert.Single(_view.Asked);

        asked.Answer = "Go on";
        Later(TeamEngine.RemindAfter);
        Assert.Single(_view.AskedAgain);
    }
}
