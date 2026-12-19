using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>A builder's question with its choices (#115): they reach you in full, whoever passes the question on.</summary>
public sealed partial class TeamEngineTests
{
    private static readonly string[] SaveChoices = ["Save next to the page, as page.md", "Ask for a folder every time"];

    [Fact]
    public void A_builders_question_without_an_Orchestrator_reaches_you_with_its_choices_in_full()
    {
        var run = Start(BuiltInTeams.QuickFixId);
        Opened(run, "p-b1");
        _view.Asked.Clear();

        _engine.Report("p-b1", TeamEngine.Outcomes.Blocked, "", "", "Where should it save?", SaveChoices, SaveChoices[1]);

        var asked = Assert.Single(_view.Asked);
        Assert.Equal("Where should it save?", asked.Text);
        Assert.Equal(SaveChoices, asked.Choices);
        Assert.Equal(SaveChoices[1], asked.Recommended);
    }

    [Fact]
    public void A_recommendation_that_isnt_one_of_the_choices_is_left_out()
    {
        var run = Start(BuiltInTeams.QuickFixId);
        Opened(run, "p-b1");
        _view.Asked.Clear();

        _engine.Report("p-b1", TeamEngine.Outcomes.Blocked, "", "", "Where should it save?", SaveChoices, "(b)");

        Assert.Null(Assert.Single(_view.Asked).Recommended);
    }

    [Fact]
    public void The_Orchestrator_reads_a_builders_choices_and_they_stay_when_it_passes_the_question_on_without_its_own()
    {
        var run = Planned();
        _engine.AgentState("p-orch", "done", "o1", null);
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b2", "p-b2");
        _view.Asked.Clear();

        _engine.Report("p-b2", TeamEngine.Outcomes.Blocked, "", "", "Where should it save?", SaveChoices, SaveChoices[0]);
        Assert.Contains(_terms.Typed, t => t.Pane == "p-orch" && SaveChoices.All(t.Text.Contains));

        _engine.PassToYou("p-orch", 2, "Where should the export save?", [], "");

        var asked = Assert.Single(_view.Asked);
        Assert.Equal("Where should the export save?", asked.Text);
        Assert.Equal(SaveChoices, asked.Choices);
        Assert.Equal(SaveChoices[0], asked.Recommended);
    }

    [Fact]
    public void A_builders_question_left_with_the_Orchestrator_reaches_you_with_its_choices()
    {
        var run = Planned();
        _engine.AgentState("p-orch", "done", "o1", null);
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b2", "p-b2");
        _view.Asked.Clear();

        _engine.Report("p-b2", TeamEngine.Outcomes.Blocked, "", "", "Where should it save?", SaveChoices, SaveChoices[0]);
        _clock.Now += TeamEngine.QuestionFallback;
        _engine.Tick();

        Assert.Equal(SaveChoices, Assert.Single(_view.Asked).Choices);
    }

    [Fact]
    public void The_Orchestrators_recommendation_wins_over_the_builders_when_it_keeps_the_builders_choices()
    {
        var run = Planned();
        _engine.AgentState("p-orch", "done", "o1", null);
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b2", "p-b2");
        _view.Asked.Clear();
        _engine.Report("p-b2", TeamEngine.Outcomes.Blocked, "", "", "Where should it save?", SaveChoices, SaveChoices[0]);

        _engine.PassToYou("p-orch", 2, "Where should the export save?", [], SaveChoices[1]);

        Assert.Equal(SaveChoices[1], Assert.Single(_view.Asked).Recommended);
    }
}
