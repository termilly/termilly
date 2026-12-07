using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>What the engine gives a member today on its first start, on a restart and on a resume, word for word.</summary>
public sealed partial class TeamEngineTests
{
    private const string Restarted = "Termilly restarted. Carry on where you were; read_board shows where things are.";
    private const string Back = "Termilly: the team is back after a break. Carry on where you were; read_board shows where things are.";
    private const string PinnedGoal = "Notepad pages can be saved as Markdown files";

    private static string OrchestratorNow() => TeamBriefsPinTests.Lines(TeamBriefsPinTests.OrchestratorText(PinnedGoal, "D:/repo"));

    private const string About = "(\"Full team\"). The team's goal: " + PinnedGoal;

    /// <summary>The branch of a task's worktree, as the run named it.</summary>
    private static string BranchOf(TeamRun run, int number) => $"{run.TeamBranch}-{number}";

    private static string BuilderNow(TeamRun run) => TeamBriefsPinTests.Lines(
        [$"You are a builder in a Termilly agent team {About}", "Your task, #1: Export one page", "A writer", .. TeamBriefsPinTests.BuilderEnd(BranchOf(run, 1))]);

    private static string DesignerNow(TeamRun run) => TeamBriefsPinTests.Lines(
        [$"You are the Designer in a Termilly agent team {About}", "Design task #2: Sketch the menu", .. TeamBriefsPinTests.DesignerEnd(BranchOf(run, 2))]);

    private static string ReviewerNow(TeamRun run) => TeamBriefsPinTests.Lines(
    [
        $"You are the Reviewer in a Termilly agent team {About}",
        $"Review task #1, \"Export one page\", at commit 3f9c2d1 on branch {BranchOf(run, 1)} (this folder). Its builder says: writer",
        "What it had to do: A writer",
        .. TeamBriefsPinTests.ReviewerEnd,
    ]);

    /// <summary>A prompt as typed today: each CR and each LF is one space.</summary>
    private static string Typed(string text) => text.Replace('\r', ' ').Replace('\n', ' ');

    /// <summary>The last terminal opened for a member got this prompt, and read_brief gives this brief.</summary>
    private void Gave(TeamRun run, string member, string pane, string prompt, string brief, string? resumed = null)
    {
        var launch = _terms.Opened.Last(o => o.Member == member);
        _engine.MemberOpened(run.Id, member, pane);
        Assert.Equal(Typed(prompt), launch.Prompt);
        Assert.Equal(resumed, launch.Resume);
        Assert.Equal(brief, _engine.Brief(pane, 1));
    }

    [Fact]
    public void Each_member_starts_on_its_brief_alone()
    {
        var run = Start();
        Gave(run, "orchestrator", "p-orch", OrchestratorNow(), OrchestratorNow());
        _engine.ProposePlan("p-orch", [new("Export one page", "A writer", [], false), new("Sketch the menu", "", [], true)], "");
        _engine.ApprovePlan(run.Id);

        Gave(run, "b1", "p-b1", BuilderNow(run), BuilderNow(run));
        Gave(run, "designer", "p-des", DesignerNow(run), DesignerNow(run));

        _engine.Report("p-b1", TeamEngine.Outcomes.Done, "3f9c2d1", "writer", "");
        Gave(run, "reviewer", "p-rev", ReviewerNow(run), ReviewerNow(run));
    }

    [Fact]
    public void A_restart_without_a_session_gives_the_brief_and_then_the_line()
    {
        var run = Start();
        Opened(run, "p-orch");

        _engine.AfterRestart();

        var whole = $"{OrchestratorNow()}\n\n{Restarted}";
        Gave(run, "orchestrator", "p-orch2", whole, whole);
    }

    [Fact]
    public void A_restart_with_a_session_types_the_line_and_keeps_the_brief_to_read()
    {
        var run = Start();
        Opened(run, "p-orch");
        _engine.AgentState("p-orch", "working", "s-orch", null);

        _engine.AfterRestart();

        Gave(run, "orchestrator", "p-orch2", Restarted, $"{OrchestratorNow()}\n\n{Restarted}", resumed: "s-orch");
    }

    [Theory]
    [InlineData(null)]
    [InlineData("s-orch")]
    public void Resume_after_Close_for_now(string? session)
    {
        var run = Start();
        Opened(run, "p-orch");
        if (session is not null)
        {
            _engine.AgentState("p-orch", "working", session, null);
        }
        _engine.CloseForNow(run.Id);

        _engine.Resume(run.Id);

        var whole = $"{OrchestratorNow()}\n\n{Back}";
        Gave(run, "orchestrator", "p-orch2", session is null ? whole : Back, whole, session);
    }

    [Fact]
    public void Members_on_a_task_are_restarted_on_their_own_briefs()
    {
        var run = Start();
        Opened(run, "p-orch");
        _engine.ProposePlan("p-orch", [new("Export one page", "A writer", [], false), new("Sketch the menu", "", [], true), new("Menu item", "", [], false)], "");
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.MemberOpened(run.Id, "designer", "p-des");
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, "3f9c2d1", "writer", "");
        _engine.MemberOpened(run.Id, "reviewer", "p-rev");

        _engine.AfterRestart();

        string Whole(string brief) => $"{brief}\n\n{Restarted}";
        Gave(run, "b1", "p-b1b", Whole(BuilderNow(run)), Whole(BuilderNow(run)));
        Gave(run, "designer", "p-des2", Whole(DesignerNow(run)), Whole(DesignerNow(run)));
        Gave(run, "reviewer", "p-rev2", Whole(ReviewerNow(run)), Whole(ReviewerNow(run)));
    }

    [Fact]
    public void A_plan_with_no_extras()
    {
        var run = Start();
        Opened(run, "p-orch");

        var said = _engine.ProposePlan("p-orch", [new(" Export one page ", " C# writer ", [], false), new("Sketch the menu", "", [1, 2, 9], true)], " One writer. ");

        Assert.Equal("The plan is with the user. Wait: Termilly tells you when it's approved or what they ask.", said);
        Assert.Equal(RunStates.PlanReady, run.State);
        Assert.Equal(("One writer.", ""), (run.PlanNote, run.PlanShort));
        Assert.Empty(run.PlanLeftOut);
        Assert.Empty(run.PlanQuestions);
        Assert.Equal(
            [(1, "Export one page", "C# writer", "", TeamRoles.Builder, TeamTaskStates.Planned, ""), (2, "Sketch the menu", "", "", TeamRoles.Designer, TeamTaskStates.Planned, "1")],
            run.Tasks.Select(t => (t.Number, t.Title, t.Details, t.DoneWhen, t.Role, t.State, string.Join(',', t.After))));
        Assert.All(run.Tasks, t => Assert.Empty(t.Files));
    }
}
