using System.IO;
using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>Ready to accept: what an approved task asks you, Send back, Auto accept and its Undo.</summary>
public sealed partial class TeamEngineTests
{
    /// <summary>A run of a team that accepts each task by itself (Settings › Teams), with #1 approved.</summary>
    private TeamRun ApprovedInATeamThatDoesNotAsk()
    {
        _teams.Mine.Add(BuiltInTeams.All.Single(t => t.Id == BuiltInTeams.FullId) with { Id = "quiet", Asks = new TeamAsks(Plan: true, Land: false) });
        var run = _engine.Start(new RunStart("quiet", "Export", "D:/repo", "", "npm run check", Show: false, null));
        _engine.ProposePlan(Opened(run, "p-orch"), [new("One", "", [], false), new("Two", "", [1], false)], "");
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, "3f9c2d1", "done", "");
        _engine.MemberOpened(run.Id, "reviewer", "p-rev");
        _engine.Review("p-rev", "3f9c2d1", true, "");
        return run;
    }

    [Fact]
    public void An_approved_task_asks_you_once_and_nothing_is_merged_until_you_accept()
    {
        var run = Approved();

        var item = Assert.Single(run.Inbox, i => i.Kind == InboxKinds.Land);
        Assert.Equal("#1 Export one page is approved. Accept it into the team branch?", item.Text);
        Assert.Null(item.Answer);
        Assert.Empty(_git.Landed);
    }

    [Fact]
    public void A_team_that_does_not_ask_accepts_by_itself_with_no_card()
    {
        var run = ApprovedInATeamThatDoesNotAsk();

        Assert.Equal(TeamTaskStates.Landed, run.Tasks[0].State);
        Assert.DoesNotContain(run.Inbox, i => i.Kind == InboxKinds.Land);
        var said = Assert.Single(run.Messages, m => m.Kind == MessageKinds.Landed);
        Assert.Equal((TeamParties.You, "#1 accepted"), (said.From, said.Text));
        Assert.False(run.Tasks[0].AcceptedByItself);
        Assert.Throws<TeamRuleException>(() => _engine.SetAutoAccept(run.Id, true));
    }

    private static readonly LandOutcome Merged = new(true, "", "merge1", Changes: new ChangeCount(1, 5, 1), Merge: new TaskMerge("before1", "merge1"));

    private static InboxItem? Card(TeamRun run, int task) => run.Inbox.SingleOrDefault(i => i.Kind == InboxKinds.Land && i.Task == task && i.Answer is null);

    /// <summary>Reports a working task done from its builder's terminal, and the Reviewer approves it.</summary>
    private void Build(TeamRun run, int number, string commit)
    {
        var builder = run.Members.Single(m => m.Task == number && m.Role == TeamRoles.Builder);
        var pane = $"p-{builder.Id}-{number}-{commit}";
        _engine.MemberOpened(run.Id, builder.Id, pane);
        _engine.Report(pane, TeamEngine.Outcomes.Done, commit, "Did it", "");
        _engine.MemberOpened(run.Id, "reviewer", $"rev-{commit}");
        _engine.Review($"rev-{commit}", commit, true, "");
    }

    /// <summary>A running run with Auto accept on: #1, #2 after it, and #3 on its own.</summary>
    private TeamRun AutoRun()
    {
        var run = Start();
        _engine.ProposePlan(Opened(run, "p-orch"), [new("One", "", [], false), new("Two", "", [1], false), new("Three", "", [], false)], "");
        _engine.ApprovePlan(run.Id);
        _git.Next = Merged;
        _engine.SetAutoAccept(run.Id, true);
        return run;
    }

    [Fact]
    public void An_approved_task_says_what_it_changed_and_who_built_it()
    {
        var run = Approved();

        Assert.Equal(_git.Work, run.Tasks[0].Work);
        Assert.Equal("Builder 1", run.Tasks[0].BuiltBy);
        Assert.Equal(0, run.Tasks[0].ReviewRounds);
        Assert.False(run.AutoAccept);
    }

    [Fact]
    public void Git_not_saying_what_a_task_changed_still_asks_you()
    {
        _git.Work = null;

        var run = Approved();

        Assert.NotNull(Card(run, 1));
        Assert.Null(run.Tasks[0].Work);
    }

    [Fact]
    public void Send_back_goes_to_the_builder_with_what_you_wrote_and_needs_words()
    {
        var run = Approved();
        Assert.Throws<TeamRuleException>(() => _engine.SendBack(run.Id, 1, " "));
        Assert.NotNull(Card(run, 1));

        _engine.SendBack(run.Id, 1, "Keep the title");

        var task = run.Tasks[0];
        Assert.Equal((TeamTaskStates.Working, "Keep the title", 1, 0), (task.State, task.Findings, task.Rounds, task.ReviewRounds));
        Assert.Null(Card(run, 1));
        Assert.Contains(run.Pending.Select(p => p.Text).Concat(_terms.Typed.Select(t => t.Text)), t => t.Contains("#1 came back: Keep the title", StringComparison.Ordinal));
        Assert.Empty(_git.Landed);
    }

    [Fact]
    public void With_Auto_accept_on_an_approved_task_goes_in_by_itself()
    {
        var run = AutoRun();

        Build(run, 1, "aaaaaaa");

        var task = run.Tasks[0];
        Assert.Equal(TeamTaskStates.Landed, task.State);
        Assert.True(task.AcceptedByItself);
        Assert.Equal(Merged.Merge, task.Merge);
        Assert.DoesNotContain(run.Inbox, i => i.Kind == InboxKinds.Land);
        var said = Assert.Single(run.Messages, m => m.Kind == MessageKinds.Landed);
        Assert.Equal((TeamParties.Termilly, "#1 accepted by itself", 1), (said.From, said.Text, said.Task));
    }

    [Fact]
    public void Auto_accept_turned_on_while_a_task_waits_accepts_it()
    {
        var run = Approved();
        _git.Next = Merged;

        _engine.SetAutoAccept(run.Id, true);

        Assert.Equal(TeamTaskStates.Landed, run.Tasks[0].State);
        Assert.Null(Card(run, 1));
    }

    [Theory]
    [InlineData("It doesn't merge into the team branch")]
    [InlineData("The check \"npm test\" failed after merging it")]
    public void What_did_not_go_in_by_itself_asks_you_at_once_with_why(string why)
    {
        var run = AutoRun();
        _git.Next = new LandOutcome(false, why);

        Build(run, 1, "aaaaaaa");

        var task = run.Tasks[0];
        Assert.Contains(run.Members, m => m.Role == TeamRoles.Builder && m.Task == 1); // its builder is still there
        Assert.Equal((TeamTaskStates.Approved, why, false), (task.State, task.NotByItself, task.AcceptedByItself));
        Assert.Contains(why, Card(run, 1)!.Text, StringComparison.Ordinal);
        Assert.Equal(_git.Work, task.Work);

        _git.Next = Merged;
        Build(run, 3, "ccccccc"); // the others still go in by themselves, and this one isn't tried again
        Assert.Equal(TeamTaskStates.Landed, run.Tasks[2].State);
        Assert.Equal(["aaaaaaa", "ccccccc"], _git.Landed);

        _engine.SendBack(run.Id, 1, "Settle it");
        Assert.Equal(TeamTaskStates.Working, task.State);
        Assert.Contains("Settle it", task.Findings, StringComparison.Ordinal);
        Assert.Contains(why, task.Findings, StringComparison.Ordinal);
        Build(run, 1, "bbbbbbb"); // new work: Auto accept may take it in
        Assert.Equal(TeamTaskStates.Landed, task.State);
    }

    [Theory]
    [InlineData("It doesn't merge into the team branch")]
    [InlineData("The check \"npm test\" failed after merging it")]
    public async Task What_you_accept_and_does_not_go_in_goes_back_to_its_builder(string why)
    {
        var run = Approved();
        _git.Next = new LandOutcome(false, why);

        await _engine.LandAsync(run.Id, 1);

        Assert.Equal((TeamTaskStates.Working, why), (run.Tasks[0].State, run.Tasks[0].Findings));
        Assert.Null(Card(run, 1));
    }

    [Fact]
    public void Auto_accept_waits_while_the_team_branch_needs_you_and_goes_on_after()
    {
        var run = AutoRun();
        _git.Next = new LandOutcome(false, "broken", Stuck: true);
        Build(run, 1, "aaaaaaa");
        _git.Next = Merged;

        Build(run, 3, "ccccccc");
        Assert.Equal(TeamTaskStates.Approved, run.Tasks[2].State);
        Assert.Null(Card(run, 3));

        _engine.Pause(run.Id, paused: false);
        Assert.Equal(TeamTaskStates.Landed, run.Tasks[2].State);
        Assert.True(run.Tasks[2].AcceptedByItself);
    }

    [Fact]
    public void Auto_accept_turned_off_while_the_team_branch_needs_you_asks_about_what_it_held()
    {
        var run = AutoRun();
        _git.Next = new LandOutcome(false, "broken", Stuck: true);
        Build(run, 1, "aaaaaaa");
        Build(run, 3, "ccccccc");

        _engine.SetAutoAccept(run.Id, false);

        Assert.NotNull(Card(run, 3));
    }

    [Fact]
    public void Undo_takes_the_merge_out_and_the_task_waits_for_you_with_Auto_accept_off()
    {
        var run = AutoRun();
        Build(run, 1, "aaaaaaa");

        _engine.UndoAccept(run.Id, 1);

        Assert.Contains("undo merge1 to before1 in " + run.LandingFolder, _finish.Log);
        Assert.Equal((TeamTaskStates.Approved, false, false), (run.Tasks[0].State, run.Tasks[0].AcceptedByItself, run.AutoAccept));
        Assert.NotNull(Card(run, 1));
        Assert.Equal(_git.Work, run.Tasks[0].Work);
        Assert.Throws<TeamRuleException>(() => _engine.UndoAccept(run.Id, 1));
    }

    [Fact]
    public void Undo_is_refused_once_another_task_was_accepted()
    {
        var run = AutoRun();
        Build(run, 1, "aaaaaaa");
        Build(run, 3, "ccccccc");
        Assert.Throws<TeamRuleException>(() => _engine.UndoAccept(run.Id, 1));
        Assert.Equal(TeamTaskStates.Landed, run.Tasks[0].State);
    }

    [Fact]
    public async Task Undo_is_refused_for_a_task_you_accepted()
    {
        var run = Approved();
        _git.Next = Merged;
        await _engine.LandAsync(run.Id, 1);

        Assert.Throws<TeamRuleException>(() => _engine.UndoAccept(run.Id, 1));
    }

    [Fact]
    public async Task A_task_built_on_an_undone_one_waits_until_that_is_accepted_again()
    {
        var run = AutoRun();
        Build(run, 1, "aaaaaaa"); // #2 starts from the team branch, with #1 in it
        _git.Has.Add("bbbbbbb has merge1");
        _engine.UndoAccept(run.Id, 1);
        Build(run, 2, "bbbbbbb");

        var refused = await Assert.ThrowsAsync<TeamRuleException>(() => _engine.LandAsync(run.Id, 2));
        Assert.Equal("#2 has #1's work in it: accept #1 first.", refused.Message);

        _engine.SetAutoAccept(run.Id, true); // #1 goes in, then #2
        Assert.True(SpinWait.SpinUntil(() => run.Accepted.Count == 2, TimeSpan.FromSeconds(10)));
        Assert.Equal([1, 2], run.Accepted);
    }

    [Fact]
    public async Task A_task_accepted_again_after_Undo_that_does_not_go_in_waits_for_you_with_why()
    {
        var run = AutoRun();
        Build(run, 1, "aaaaaaa");
        _engine.UndoAccept(run.Id, 1);
        _git.Next = new LandOutcome(false, "The check failed");

        await _engine.LandAsync(run.Id, 1);

        Assert.Equal((TeamTaskStates.Approved, "The check failed"), (run.Tasks[0].State, run.Tasks[0].NotByItself));
        Assert.NotNull(Card(run, 1));
        Assert.NotNull(run.Tasks[0].Work);
    }

    [Fact]
    public void Auto_accept_turned_off_holds_back_what_waits_behind_a_landing()
    {
        var run = AutoRun();
        _engine.SetAutoAccept(run.Id, false);
        Build(run, 1, "aaaaaaa");
        Build(run, 3, "ccccccc");
        _git.Hold = new TaskCompletionSource<LandOutcome>();
        _engine.SetAutoAccept(run.Id, true); // #1 merges, #3 waits behind it
        Assert.Equal(TeamTaskStates.Landing, run.Tasks[2].State);

        _engine.SetAutoAccept(run.Id, false);
        _git.Hold.SetResult(Merged);

        Assert.True(SpinWait.SpinUntil(() => run.Tasks[2].State == TeamTaskStates.Approved, TimeSpan.FromSeconds(10)));
        Assert.Equal(TeamTaskStates.Landed, run.Tasks[0].State);
        Assert.Equal(["aaaaaaa"], _git.Landed);
    }

    [Fact]
    public void After_a_restart_the_landing_merged_already_goes_first()
    {
        var run = AutoRun();
        _engine.SetAutoAccept(run.Id, false);
        Build(run, 1, "aaaaaaa");
        Build(run, 3, "ccccccc");
        run.AutoAccept = true;
        run.Tasks[0].State = run.Tasks[2].State = TeamTaskStates.Landing;
        _git.Has.Add($"{run.TeamBranch} has ccccccc");

        _engine.AfterRestart();

        Assert.True(SpinWait.SpinUntil(() => _git.Landed.Count == 2, TimeSpan.FromSeconds(10)));
        Assert.Equal(["ccccccc", "aaaaaaa"], _git.Landed);
    }

    [Fact]
    public void A_card_from_before_this_gets_what_its_task_changed_after_a_restart()
    {
        var run = Approved();
        run.Tasks[0].Work = null;

        _engine.AfterRestart();

        Assert.Equal(_git.Work, run.Tasks[0].Work);
    }

    [Fact]
    public void Send_back_after_Undo_gives_the_task_to_a_free_builder_on_its_own_branch()
    {
        var run = AutoRun();
        Build(run, 1, "aaaaaaa");
        _engine.UndoAccept(run.Id, 1);
        _git.ReopenThrows = new IOException("in use");
        Assert.Throws<IOException>(() => _engine.SendBack(run.Id, 1, "Again"));
        Assert.Equal(TeamTaskStates.Approved, run.Tasks[0].State);
        _git.ReopenThrows = null;

        _engine.SendBack(run.Id, 1, "Again");

        Assert.Equal([run.Tasks[0].Branch!], _git.Reopened);
        Assert.Contains(run.Tasks[0].State, new[] { TeamTaskStates.Ready, TeamTaskStates.Working });
    }

    [Fact]
    public void Undo_of_the_last_task_takes_the_summary_back()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _git.Next = Merged;
        _engine.SetAutoAccept(run.Id, true);
        foreach (var task in run.Tasks.ToList())
        {
            Build(run, task.Number, $"aaaaaa{task.Number}");
        }
        _engine.Done("p-orch", "All done");
        Assert.NotNull(run.Summary);

        _engine.UndoAccept(run.Id, run.Tasks[^1].Number);

        Assert.Null(run.Summary);
        Assert.DoesNotContain(run.Inbox, i => i.Kind == InboxKinds.Goal && i.Answer is null);
        Assert.Throws<TeamRuleException>(() => _engine.Done("p-orch", "All done"));
    }

    [Fact]
    public void The_goal_line_is_the_Orchestrators_on_one_line_and_not_too_long()
    {
        var run = Start();
        var pane = Opened(run, "p-orch");

        _engine.SummarizeGoal(pane, " Pages export\nas Markdown ");
        Assert.Equal("Pages export as Markdown", run.GoalLine);

        _engine.SummarizeGoal(pane, string.Concat(Enumerable.Repeat("word ", 60)));
        Assert.InRange(run.GoalLine.Length, 100, 140);
        Assert.EndsWith("word…", run.GoalLine, StringComparison.Ordinal);
        Assert.Throws<TeamRuleException>(() => _engine.SummarizeGoal(pane, " "));
        Assert.Contains("summarize_goal", TeamBriefs.Orchestrator(run), StringComparison.Ordinal);
    }

    [Fact]
    public void A_plan_keeps_its_approach_in_short_beside_the_whole_one()
    {
        var run = Start();

        _engine.ProposePlan(Opened(run, "p-orch"), [new("One", "", [], false)], "The whole approach", new PlanExtras([], [], "One writer. Then a menu."));

        Assert.Equal(("The whole approach", "One writer. Then a menu."), (run.PlanNote, run.PlanShort));
    }
}
