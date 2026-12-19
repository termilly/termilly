using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>Tasks of a plan that change the same files at the same time: found, put in order, undone, or left as they are.</summary>
public sealed partial class TeamEngineTests
{
    private const string Menu = "js/menu.js";

    private static PlannedTask Changes(string title, int[] after, params string[] files) => new(title, "", after, false, "", files);

    private TeamRun PlannedWith(params PlannedTask[] tasks) => PlannedIn(Start(), tasks);

    private TeamRun PlannedIn(TeamRun run, params PlannedTask[] tasks)
    {
        _engine.ProposePlan(Opened(run, "p-orch"), tasks, "");
        return run;
    }

    private static string PlanOf(TeamRun run) => run.Inbox.Single(i => i.Kind == InboxKinds.Plan && i.Answer is null).Id;

    private static IEnumerable<string> Found(TeamRun run) => run.PlanShared.Select(s => $"{string.Join(",", s.Tasks)}: {string.Join(",", s.Files)}");

    /// <summary>A team of its own, with this many builders at once and whether it asks about the plan.</summary>
    private TeamRun StartWith(int buildersAtOnce, bool asksPlan = true)
    {
        var full = BuiltInTeams.All.Single(t => t.Id == BuiltInTeams.FullId);
        _teams.Mine.Add(full with { Id = "own", BuiltIn = false, BuildersAtOnce = buildersAtOnce, Asks = full.Asks with { Plan = asksPlan } });
        return Start("own");
    }

    [Fact]
    public void Two_tasks_side_by_side_on_one_file_are_found_however_its_path_is_written()
    {
        var run = PlannedWith(Changes("Writer", [], "js/writer.js"), Changes("One page", [1], Menu, "js/one.js"), Changes("All pages", [1], @".\js\menu.js"));

        Assert.Equal(["2,3: js/menu.js"], Found(run));
        Assert.Equal(["js/menu.js", @".\js\menu.js"], run.PlanShared[0].Written);
        Assert.Equal([@".\js\menu.js"], run.Tasks[2].Files); // the plan keeps its own words
        Assert.Null(run.PlanShared[0].Choice);
        Assert.False(run.PlanShared[0].Settled);
    }

    [Fact]
    public void Tasks_that_already_wait_for_each_other_also_through_another_share_nothing()
    {
        var run = PlannedWith(Changes("First", [], Menu), Changes("Between", [1], "js/other.js"), Changes("Last", [2], Menu));

        Assert.Empty(run.PlanShared);
    }

    [Fact]
    public void One_builder_at_a_time_shares_nothing()
    {
        var run = PlannedIn(StartWith(buildersAtOnce: 1), Changes("One page", [], Menu), Changes("All pages", [], Menu));

        Assert.Empty(run.PlanShared);
    }

    [Fact]
    public void Names_that_differ_in_case_are_one_file_only_where_the_system_says_so()
    {
        var run = PlannedWith(Changes("One page", [], Menu), Changes("All pages", [], "js/Menu.js"));

        Assert.Equal(OperatingSystem.IsWindows() ? 1 : 0, run.PlanShared.Count);
    }

    [Theory]
    [InlineData(1, 0)]
    [InlineData(2, 1)]
    public void A_design_a_Builder_makes_counts_as_the_Builders(int buildersAtOnce, int found)
    {
        var full = BuiltInTeams.All.Single(t => t.Id == BuiltInTeams.FullId);
        _teams.Mine.Add(full with { Id = "plain", BuiltIn = false, BuildersAtOnce = buildersAtOnce, Members = [.. full.Members.Where(m => m.Role != TeamRoles.Designer)] });

        var run = PlannedIn(Start("plain"), Changes("Look", [], Menu) with { Design = true }, Changes("Menu", [], Menu));

        Assert.Equal(found, run.PlanShared.Count);
    }

    [Fact]
    public void One_specialists_tasks_are_never_side_by_side()
    {
        var docs = new TeamMemberSpec(TeamRoles.Builder, "claude", "", "", Specialist: new Specialist("Docs writer"));
        _teams.Mine.Add(WithSpecialists(2, docs));
        var run = PlannedIn(Start(_teams.Mine[^1].Id), Changes("Guide", [], Menu) with { Who = "Docs writer" }, Changes("Readme", [], Menu) with { Who = "Docs writer" }, Changes("Menu", [], Menu));

        Assert.Equal(["1,2,3: js/menu.js"], Found(run)); // each beside the Builder's
        run = PlannedOnly(run, Changes("Guide", [], Menu) with { Who = "Docs writer" }, Changes("Readme", [], Menu) with { Who = "Docs writer" });
        Assert.Empty(run.PlanShared);
    }

    /// <summary>The Orchestrator proposes again, with these tasks.</summary>
    private TeamRun PlannedOnly(TeamRun run, params PlannedTask[] tasks)
    {
        _engine.ProposePlan("p-orch", tasks, "");
        return run;
    }

    [Fact]
    public void The_same_tasks_on_several_files_are_one_entry_and_other_tasks_another()
    {
        var run = PlannedWith(Changes("A", [], Menu, "b.js", "c.js"), Changes("B", [], "b.js", Menu), Changes("C", [], "c.js"));

        Assert.Equal(["1,2: js/menu.js,b.js", "1,3: c.js"], Found(run));
    }

    [Fact]
    public void In_order_the_second_starts_only_once_the_first_is_accepted()
    {
        var run = PlannedWith(Changes("One page", [], Menu), Changes("All pages", [], Menu));

        _engine.ChooseShared(run.Id, PlanOf(run), 0, SharedChoices.InOrder);
        Assert.Equal([1], run.Tasks[1].After);
        Assert.True(run.PlanShared[0].Settled);

        _engine.ApprovePlan(run.Id);

        Assert.Equal(TeamTaskStates.Working, run.Tasks[0].State);
        Assert.Equal(TeamTaskStates.Planned, run.Tasks[1].State);
        Assert.Contains(run.Messages, m => m.Text == "Plan approved. #2 waits for #1.");
        var toOrchestrator = _terms.Typed.Where(t => t.Pane == "p-orch").Select(t => t.Text).Concat(run.Pending.Select(p => p.Text));
        Assert.Contains(toOrchestrator, t => t.Contains("#2 waits for #1.", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData(null)]
    [InlineData(SharedChoices.AsIs)]
    public void Not_chosen_or_left_as_is_both_start(string? choice)
    {
        var run = PlannedWith(Changes("One page", [], Menu), Changes("All pages", [], Menu));
        if (choice is not null)
        {
            _engine.ChooseShared(run.Id, PlanOf(run), 0, choice);
        }

        _engine.ApprovePlan(run.Id);

        Assert.All(run.Tasks, t => Assert.Equal(TeamTaskStates.Working, t.State));
        Assert.Contains(run.Messages, m => m.Text == "Plan approved");
    }

    [Fact]
    public void Three_tasks_run_one_after_another()
    {
        var run = PlannedWith(Changes("A", [], Menu), Changes("B", [], Menu), Changes("C", [], Menu));

        _engine.ChooseShared(run.Id, PlanOf(run), 0, SharedChoices.InOrder);

        Assert.Equal([1], run.Tasks[1].After);
        Assert.Equal([2], run.Tasks[2].After);
    }

    [Fact]
    public void Undo_takes_out_only_what_the_choice_put_in_and_what_another_still_asks_for_stays()
    {
        // 1,2,3 share the menu; 2 and 3 share b.js too.
        var run = PlannedWith(Changes("A", [], Menu), Changes("B", [], Menu, "b.js"), Changes("C", [], Menu, "b.js"), Changes("D", [1], "d.js"));
        Assert.Equal(["1,2,3: js/menu.js", "2,3: b.js"], Found(run));
        var plan = PlanOf(run);

        _engine.ChooseShared(run.Id, plan, 0, SharedChoices.InOrder);
        Assert.True(run.PlanShared[1].Settled); // the first choice settles it
        _engine.ChooseShared(run.Id, plan, 1, SharedChoices.InOrder);
        _engine.ChooseShared(run.Id, plan, 0, "");

        Assert.Empty(run.Tasks[1].After);
        Assert.Equal([2], run.Tasks[2].After);
        Assert.Equal([1], run.Tasks[3].After); // the plan's own
        Assert.Null(run.PlanShared[0].Choice);
        Assert.False(run.PlanShared[0].Settled);
    }

    [Fact]
    public void A_choice_about_a_plan_replaced_meanwhile_or_an_unknown_one_is_refused()
    {
        var run = PlannedWith(Changes("One page", [], Menu), Changes("All pages", [], Menu));
        var plan = PlanOf(run);

        Assert.Throws<TeamRuleException>(() => _engine.ChooseShared(run.Id, "old", 0, SharedChoices.InOrder));
        Assert.Throws<TeamRuleException>(() => _engine.ChooseShared(run.Id, plan, 1, SharedChoices.InOrder));
        Assert.Throws<TeamRuleException>(() => _engine.ChooseShared(run.Id, plan, 0, "maybe"));
        _engine.ApprovePlan(run.Id);
        Assert.Throws<TeamRuleException>(() => _engine.ChooseShared(run.Id, plan, 0, SharedChoices.InOrder));
    }

    [Fact]
    public void A_team_that_does_not_ask_goes_on_with_a_line_in_Activity()
    {
        var run = PlannedIn(StartWith(buildersAtOnce: 2, asksPlan: false), Changes("One page", [], Menu), Changes("All pages", [], Menu));

        Assert.Equal(RunStates.Running, run.State);
        Assert.All(run.Tasks, t => Assert.Equal(TeamTaskStates.Working, t.State));
        Assert.Contains(run.Messages, m => m.Text == "#1 and #2 both change js/menu.js and run side by side");
    }
}
