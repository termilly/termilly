using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>Specialists: members of your own the plan gives tasks to by name.</summary>
public sealed partial class TeamEngineTests
{
    private const string Docs = "Docs writer";
    private const string DocsWay = "Write the docs only.";

    private static TeamMemberSpec SpecialistSpec(string name, string role = TeamRoles.Builder, string? instructions = DocsWay) =>
        new(role, TeamAgents.Codex, "gpt-docs", TeamStarts.PerTask, instructions, Specialist: new(name, $"{name} work comes up"));

    private static TeamDefinition WithSpecialists(int buildersAtOnce, params TeamMemberSpec[] specialists)
    {
        var full = BuiltInTeams.All.First(t => t.Id == BuiltInTeams.FullId);
        // Listed first, so a lookup by role alone would pick one of them.
        return full with { Id = OwnId, BuiltIn = false, BuildersAtOnce = buildersAtOnce, Members = [.. specialists, .. full.Members] };
    }

    private static PlannedTask For(string title, string who) => new(title, "", [], false, Who: who);

    private TeamRun PlannedWith(int buildersAtOnce, params PlannedTask[] tasks)
    {
        _teams.Mine.Add(WithSpecialists(buildersAtOnce, SpecialistSpec(Docs), SpecialistSpec("Checker", TeamRoles.Reviewer)));
        var run = Start(OwnId);
        Opened(run, "p-orch");
        _engine.ProposePlan("p-orch", tasks, "");
        _engine.ApprovePlan(run.Id);
        return run;
    }

    private static string[] On(TeamRun run) => [.. run.Tasks.Select(t => t.State == TeamTaskStates.Working ? t.Member! : "")];

    [Fact]
    public void A_task_with_who_starts_that_specialist_with_its_agent_model_instructions_and_name()
    {
        var run = PlannedWith(2, For("Write the guide", "docs WRITER"));

        var launch = _terms.Opened[^1];
        Assert.Equal(("s1", Docs, TeamAgents.Codex, "gpt-docs", false), (launch.Member, launch.Name, launch.Agent, launch.Model, launch.ReadOnly));
        Assert.Contains(DocsWay, launch.Prompt);
        Assert.Contains($"You are the {Docs} in a Termilly agent team", launch.Prompt);
        Assert.DoesNotContain("Change only what the task needs", launch.Prompt);
        Assert.Equal(Docs, run.Tasks[0].Who);
    }

    [Fact]
    public void Plain_tasks_get_Builders_and_our_instructions()
    {
        var run = PlannedWith(2, For("Code it", "builder"), For("Test it", ""));

        Assert.Equal(["b1", "b2"], On(run));
        Assert.All(run.Tasks, t => Assert.Null(t.Who));
        Assert.DoesNotContain(DocsWay, _terms.Opened[^1].Prompt);
    }

    [Fact]
    public void A_busy_specialists_next_task_waits_without_taking_a_builder_slot()
    {
        var run = PlannedWith(2, For("Guide", Docs), For("Changelog", Docs), For("Code", ""), For("Tests", ""));

        Assert.Equal(["s1", "", "b1", ""], On(run));
    }

    [Fact]
    public void Builders_at_once_counts_a_specialists_task()
    {
        var run = PlannedWith(1, For("Guide", Docs), For("Code", ""));

        Assert.Equal(["s1", ""], On(run));
    }

    [Theory]
    [InlineData("Poet", false, "\"Poet\" can't be given a task. who is one of: Builder, Docs writer.")]
    [InlineData("Checker", false, "\"Checker\" can't be given a task. who is one of: Builder, Docs writer.")]
    [InlineData(Docs, true, "\"Menu\" is a design task, which the Designer does: leave who out.")]
    [InlineData("Builder", true, "\"Menu\" is a design task, which the Designer does: leave who out.")]
    public void A_who_that_cannot_be_is_refused_and_the_plan_before_it_stays(string who, bool design, string why)
    {
        _teams.Mine.Add(WithSpecialists(2, SpecialistSpec(Docs), SpecialistSpec("Checker", TeamRoles.Reviewer)));
        var run = Start(OwnId);
        Opened(run, "p-orch");
        _engine.ProposePlan("p-orch", [For("Guide", Docs)], "");

        var refused = Assert.Throws<TeamRuleException>(() => _engine.ProposePlan("p-orch", [new("Menu", "", [], design, Who: who)], ""));

        Assert.Equal(why, refused.Message);
        Assert.Equal("Guide", Assert.Single(run.Tasks).Title);
    }

    [Fact]
    public void The_Orchestrator_hears_of_the_specialists_only_when_the_team_has_some()
    {
        _teams.Mine.Add(WithSpecialists(2, SpecialistSpec(Docs)));

        Start(OwnId);

        Assert.Contains("set that task's who", _terms.Opened[^1].Prompt);
        Assert.Contains($"- {Docs}: {Docs} work comes up", _terms.Opened[^1].Prompt);
    }

    [Fact]
    public void The_Orchestrator_hears_of_specialists_that_review_even_with_no_other()
    {
        _teams.Mine.Add(WithSpecialists(2, SpecialistSpec("Checker", TeamRoles.Reviewer)));

        Start(OwnId);

        Assert.Contains("who takes only a specialist that builds", _terms.Opened[^1].Prompt);
        Assert.Contains("- Checker (reviews): Checker work comes up", _terms.Opened[^1].Prompt);
    }

    [Fact]
    public void A_note_to_an_idle_specialist_waits_for_its_task_without_starting_it()
    {
        _teams.Mine.Add(WithSpecialists(2, SpecialistSpec(Docs)));
        var run = Start(OwnId);
        Opened(run, "p-orch");

        var reply = _engine.Post("p-orch", Docs, "Keep it short");

        Assert.Equal($"{Docs} gets it when it starts on a task.", reply);
        Assert.Equal("orchestrator", Assert.Single(_terms.Opened).Member);

        _engine.ProposePlan("p-orch", [For("Guide", Docs)], "");
        _engine.ApprovePlan(run.Id);
        Assert.Contains($"You are the {Docs}", _terms.Opened[^1].Prompt);
        _engine.MemberOpened(run.Id, "s1", "p-docs");
        _engine.AgentState("p-docs", AgentStates.Done, null, null);
        Assert.Contains(_terms.Typed, l => l.Pane == "p-docs" && l.Text.Contains("Keep it short"));
    }

    [Fact]
    public void A_note_after_a_failed_task_skips_its_old_terminal_and_reaches_the_next_one()
    {
        var run = PlannedWith(2, For("Guide", Docs));
        _engine.MemberOpened(run.Id, "s1", "p-docs");
        _engine.Report("p-docs", TeamEngine.Outcomes.Failed, "", "no", "");

        _engine.Post("p-orch", Docs, "Keep it short");
        _engine.AgentState("p-docs", AgentStates.Done, null, null);

        Assert.DoesNotContain(_terms.Typed, l => l.Pane == "p-docs");
        _engine.Retry(run.Id, 1);
        _engine.MemberOpened(run.Id, "s1", "p-docs2");
        _engine.AgentState("p-docs2", AgentStates.Done, null, null);
        Assert.Contains(_terms.Typed, l => l.Pane == "p-docs2" && l.Text.Contains("Keep it short"));
    }

    [Fact]
    public void Closing_a_specialists_terminal_starts_its_next_task()
    {
        var run = PlannedWith(2, For("Guide", Docs), For("Changelog", Docs));
        _engine.MemberOpened(run.Id, "s1", "p-docs");

        _engine.PaneClosed("p-docs");

        Assert.Equal(["", "s1"], On(run));
    }

    [Fact]
    public void A_review_and_a_send_back_go_to_our_Reviewer_and_back_to_the_specialist()
    {
        var run = PlannedWith(2, For("Guide", Docs));
        _engine.MemberOpened(run.Id, "s1", "p-docs");
        _engine.Report("p-docs", TeamEngine.Outcomes.Done, "3f9c2d1", "guide", "");
        Assert.Equal("reviewer", _terms.Opened[^1].Member);
        _engine.MemberOpened(run.Id, "reviewer", "p-rev");

        _engine.Review("p-rev", "3f9c2d1", approve: false, "Too long");

        Assert.Equal(["s1"], On(run));
        Assert.Contains(run.Pending, p => p.Member == "s1" && p.Text.Contains("Too long"));
    }

    [Fact]
    public void Retry_gives_a_failed_task_to_the_same_specialist()
    {
        var run = PlannedWith(2, For("Guide", Docs));
        _engine.MemberOpened(run.Id, "s1", "p-docs");
        _engine.Report("p-docs", TeamEngine.Outcomes.Failed, "", "no", "");

        _engine.Retry(run.Id, 1);

        Assert.Equal(["s1"], On(run));
    }

    [Fact]
    public void A_send_back_after_Undo_goes_to_the_same_specialist()
    {
        var run = PlannedWith(2, For("Guide", Docs), For("Code", ""));
        _git.Next = Merged;
        _engine.SetAutoAccept(run.Id, true);
        _engine.MemberOpened(run.Id, "s1", "p-docs");
        _engine.Report("p-docs", TeamEngine.Outcomes.Done, "3f9c2d1", "guide", "");
        _engine.MemberOpened(run.Id, "reviewer", "p-rev");
        _engine.Review("p-rev", "3f9c2d1", approve: true, "");
        Assert.Equal(TeamTaskStates.Landed, run.Tasks[0].State);

        _engine.UndoAccept(run.Id, 1);
        _engine.SendBack(run.Id, 1, "Shorter");

        Assert.Equal("s1", On(run)[0]);
    }

    [Fact]
    public void A_team_without_an_Orchestrator_has_no_specialists_in_a_run()
    {
        var quick = BuiltInTeams.All.First(t => t.Id == BuiltInTeams.QuickFixId);
        _teams.Mine.Add(quick with { Id = OwnId, Members = [SpecialistSpec(Docs), .. quick.Members] });

        var run = Start(OwnId);

        Assert.Equal(["Builder 1", "Reviewer"], run.Members.Select(m => m.Name));
    }

    [Theory]
    [InlineData("  ", TeamRoles.Builder, DocsWay, "A specialist needs a name.")]
    [InlineData("Builder 3", TeamRoles.Builder, DocsWay, "\"Builder 3\" is a name Termilly uses: give the specialist another.")]
    [InlineData("you", TeamRoles.Builder, DocsWay, "\"you\" is a name Termilly uses: give the specialist another.")]
    [InlineData("Reviewer", TeamRoles.Builder, DocsWay, "\"Reviewer\" is a name Termilly uses: give the specialist another.")]
    [InlineData(" docs writer ", TeamRoles.Builder, DocsWay, "Two specialists are called \"docs writer\".")]
    [InlineData("b1", TeamRoles.Builder, DocsWay, "\"b1\" is a name Termilly uses: give the specialist another.")]
    [InlineData("S2", TeamRoles.Builder, DocsWay, "\"S2\" is a name Termilly uses: give the specialist another.")]
    [InlineData("Poet", TeamRoles.Designer, DocsWay, "Poet works as a Builder or a Reviewer.")]
    [InlineData("Poet", TeamRoles.Builder, " ", "Poet needs instructions.")]
    public void A_specialist_that_cannot_be_saved_is_refused_saying_which(string name, string role, string instructions, string why)
    {
        var team = WithSpecialists(2, SpecialistSpec(Docs), SpecialistSpec(name, role, instructions));

        var refused = Assert.Throws<SpecialistRefusedException>(() => Specialists.Checked(team));
        Assert.Equal(why, refused.Message);
        Assert.Equal(why.EndsWith("needs instructions.", StringComparison.Ordinal) ? SpecialistFields.Instructions : SpecialistFields.Name, refused.At.Field);
        Assert.Equal(team.Members.ToList().FindLastIndex(m => m.Specialist is not null), refused.At.Row);
    }
}
