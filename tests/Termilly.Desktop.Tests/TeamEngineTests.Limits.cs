using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>A usage limit that is used up: its agent's members wait and go on by themselves; the rest keep working.</summary>
public sealed partial class TeamEngineTests
{
    private const string FiveHourSaid = "You've hit your session limit";
    private static readonly TimeSpan FourHours = TimeSpan.FromHours(4);

    private PlanLimits Used(double five, TimeSpan fiveIn, double week = 20, int weekInDays = 3) => new(
        new PlanWindow(five, (_clock.Now + fiveIn).ToUnixTimeSeconds()), new PlanWindow(week, (_clock.Now + TimeSpan.FromDays(weekInDays)).ToUnixTimeSeconds()));

    /// <summary>A run with both builders at work.</summary>
    private TeamRun Building()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        foreach (var id in new[] { "b1", "b2" })
        {
            _engine.MemberOpened(run.Id, id, $"p-{id}");
            _engine.AgentState($"p-{id}", AgentStates.Working, $"s-{id}", null);
        }
        _view.Asked.Clear();
        return run;
    }

    private static RunMember MemberOf(TeamRun run, string id) => run.Members.Single(m => m.Id == id);

    private void StoppedByLimit(string id, string? said = FiveHourSaid)
    {
        _engine.AgentState($"p-{id}", AgentStates.Error, $"s-{id}", null);
        _engine.LimitReached($"p-{id}", $"s-{id}", said);
    }

    [Fact]
    public void A_member_waits_for_the_reset_with_no_notification_and_then_its_session_goes_on()
    {
        var run = Building();
        _engine.LimitsRead("p-b1", TeamAgents.Claude, Used(98, FourHours));
        StoppedByLimit("b1");

        Assert.Equal(MemberStates.Limited, MemberOf(run, "b1").State);
        Assert.Equal(MemberStates.Working, MemberOf(run, "b2").State);
        var limit = Assert.Single(run.Limits);
        Assert.Equal((LimitWindows.FiveHour, _clock.Now + FourHours), (limit.Window, limit.Until));
        Assert.Contains(run.Messages, m => m.Text.StartsWith("Claude's 5-hour limit is used up. Its members go on ", StringComparison.Ordinal) && m.To != TeamParties.You);
        Assert.Empty(_view.Asked);
        var opened = _terms.Opened.Count;

        Later(FourHours);
        Assert.Equal(opened, _terms.Opened.Count);
        Later(TeamEngine.AfterReset);

        var again = _terms.Opened[^1];
        Assert.Equal(("b1", "s-b1"), (again.Member, again.Resume));
        Assert.StartsWith("Termilly: your usage limit is back.", again.Prompt);
        Assert.Contains("p-b1", _terms.Closed);
        Assert.Empty(run.Limits);
        Assert.Contains(run.Messages, m => m.Text == "Claude's limit is back. Builder 1 goes on with #1.");
        Assert.Equal(TeamTaskStates.Working, run.Tasks[0].State);
    }

    [Fact]
    public void The_second_member_to_stop_says_nothing_new_and_both_go_on()
    {
        var run = Building();
        _engine.LimitsRead("p-b1", TeamAgents.Claude, Used(100, FourHours));
        StoppedByLimit("b1");
        StoppedByLimit("b2");

        Assert.Single(run.Messages, m => m.Text.Contains("is used up"));
        Later(FourHours + TeamEngine.AfterReset);

        Assert.Contains(run.Messages, m => m.Text == "Claude's limit is back. Builder 1 goes on with #1, Builder 2 goes on with #2.");
    }

    [Fact]
    public void What_is_for_a_waiting_member_is_kept_until_it_goes_on()
    {
        var run = Building();
        _engine.LimitsRead("p-b1", TeamAgents.Claude, Used(100, FourHours));
        StoppedByLimit("b1");
        _terms.Typed.Clear();

        _engine.Post("p-orch", "Builder 1", "Use tabs");
        Later(TeamEngine.RemindAfter * 3);
        Assert.DoesNotContain(_terms.Typed, t => t.Pane == "p-b1");

        Later(FourHours);
        Assert.Contains("Use tabs", _terms.Opened[^1].Prompt);
    }

    [Fact]
    public void A_wait_of_days_asks_you_and_closing_the_run_answers_it()
    {
        var run = Building();
        _engine.LimitsRead("p-b1", TeamAgents.Claude, Used(40, FourHours, week: 100));
        StoppedByLimit("b1", "You've hit your weekly limit");

        var ask = Assert.Single(_view.Asked);
        Assert.Equal(InboxKinds.Limit, ask.Kind);
        Assert.StartsWith("Claude's weekly limit is used up. It's back ", ask.Text);

        _engine.CloseForNow(run.Id);
        Assert.Equal("Closed for now", ask.Answer);
    }

    [Fact]
    public void Wait_until_then_answers_it_and_the_member_still_goes_on()
    {
        var run = Building();
        _engine.LimitsRead("p-b1", TeamAgents.Claude, Used(40, FourHours, week: 100));
        StoppedByLimit("b1", "You've hit your weekly limit");

        _engine.Answer(run.Id, _view.Asked[0].Id, "Wait until then");
        Later(TimeSpan.FromDays(3) + TeamEngine.AfterReset);

        Assert.Equal("b1", _terms.Opened[^1].Member);
    }

    [Fact]
    public void When_the_reset_is_not_known_it_tries_again_after_a_while()
    {
        var run = Building();
        StoppedByLimit("b1", null);

        Assert.Equal((LimitWindows.Unknown, _clock.Now + TeamEngine.TryLimitAgain), (run.Limits[0].Window, run.Limits[0].Until));
        _engine.LimitsRead("p-b1", TeamAgents.Claude, Used(100, FourHours));
        Assert.Equal(LimitWindows.FiveHour, Assert.Single(run.Limits).Window);
    }

    [Fact]
    public void Figures_that_are_full_do_not_stop_a_Claude_member_that_works_on()
    {
        var run = Building();

        _engine.LimitsRead("p-b1", TeamAgents.Claude, Used(100, FourHours));

        Assert.Empty(run.Limits);
        Assert.Equal(MemberStates.Working, MemberOf(run, "b1").State);
    }

    [Fact]
    public void A_terminal_outside_the_team_says_nothing_of_its_members_limits()
    {
        var run = Building();

        _engine.LimitsRead("another", TeamAgents.Claude, Used(100, FourHours));
        StoppedByLimit("b1", null);

        Assert.Equal(LimitWindows.Unknown, run.Limits[0].Window);
    }

    [Fact]
    public void An_agent_a_member_runs_itself_does_not_make_it_wait()
    {
        var run = Building();

        _engine.LimitReached("p-b1", "nested", FiveHourSaid);

        Assert.Equal(MemberStates.Working, MemberOf(run, "b1").State);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void A_restart_or_a_break_before_the_reset_opens_nobody_who_waits_for_it(bool restart)
    {
        var run = Building();
        _engine.LimitsRead("p-b1", TeamAgents.Claude, Used(98, FourHours));
        StoppedByLimit("b1");
        var opened = _terms.Opened.Count;

        if (restart)
        {
            _engine.AfterRestart();
        }
        else
        {
            _engine.CloseForNow(run.Id);
            _engine.Resume(run.Id);
        }
        Assert.DoesNotContain(_terms.Opened.Skip(opened), o => o.Member == "b1");
        Assert.Equal(MemberStates.Limited, MemberOf(run, "b1").State);

        Later(FourHours + TeamEngine.AfterReset);
        Assert.Equal("s-b1", Assert.Single(_terms.Opened.Skip(opened), o => o.Member == "b1").Resume);
    }

    [Fact]
    public void A_Codex_review_that_ended_with_no_verdict_before_the_figures_came_waits_too()
    {
        var run = Building();
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, "3f9c2d1", "Did it", "");
        _engine.MemberOpened(run.Id, "reviewer", "p-rev");
        _engine.AgentState("p-rev", AgentStates.Working, "s-rev", null);
        _engine.AgentState("p-rev", AgentStates.Done, "s-rev", null);

        _engine.LimitsRead(null, TeamAgents.Codex, Used(100, FourHours));
        Assert.Equal(MemberStates.Limited, MemberOf(run, "reviewer").State);
    }

    [Fact]
    public void Codex_used_up_makes_its_working_members_wait_and_one_that_goes_on_works_again()
    {
        var run = Building();
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, "3f9c2d1", "Did it", "");
        _engine.MemberOpened(run.Id, "reviewer", "p-rev");
        _engine.AgentState("p-rev", AgentStates.Working, "s-rev", null);

        _engine.LimitsRead(null, TeamAgents.Codex, Used(100, FourHours));
        Assert.Equal(MemberStates.Limited, MemberOf(run, "reviewer").State);
        Assert.Equal(MemberStates.Working, MemberOf(run, "b2").State);
        _engine.AgentState("p-rev", AgentStates.Done, "s-rev", null);
        Assert.Equal(MemberStates.Limited, MemberOf(run, "reviewer").State);

        _engine.AgentState("p-rev", AgentStates.Working, "s-rev", null);
        _engine.LimitsRead(null, TeamAgents.Codex, Used(100, FourHours));
        Assert.Single(run.Messages, m => m.Text.Contains("is used up"));
        Later(FourHours + TeamEngine.AfterReset);
        Assert.Contains(run.Messages, m => m.Text == "Codex's limit is back. Reviewer goes on with #1.");
    }
}
