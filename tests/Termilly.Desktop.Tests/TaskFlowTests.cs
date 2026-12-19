using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>A team task's steps: nothing skips review, nothing lands unapproved, tasks start when what they wait on has landed.</summary>
public sealed class TaskFlowTests
{
    private static TeamRun Run(int builders = 2) => new()
    {
        Id = "r1",
        Team = new TeamDefinition("full", "Full team", [], new TeamAsks(), builders, 15, 60),
        State = RunStates.PlanReady,
        Tasks =
        [
            new RunTask { Number = 1, Title = "Export one page" },
            new RunTask { Number = 2, Title = "Menu item" },
            new RunTask { Number = 3, Title = "Export all", After = [1] },
            new RunTask { Number = 4, Title = "Tests", After = [2, 3] },
        ],
    };

    [Fact]
    public void Approving_the_plan_readies_the_tasks_that_wait_on_nothing()
    {
        var run = Run();
        TaskFlow.ApprovePlan(run);

        Assert.Equal(RunStates.Running, run.State);
        Assert.Equal([TeamTaskStates.Ready, TeamTaskStates.Ready, TeamTaskStates.Planned, TeamTaskStates.Planned], run.Tasks.Select(t => t.State));
        Assert.Throws<TeamRuleException>(() => TaskFlow.ApprovePlan(run));
    }

    [Fact]
    public void A_task_goes_from_working_through_review_to_landed_and_frees_the_ones_after_it()
    {
        var run = Run();
        TaskFlow.ApprovePlan(run);
        var one = run.Tasks[0];
        TaskFlow.Start(one, "b1");
        TaskFlow.Done(one, "3f9c2d1aa", "writer and tests");
        Assert.Equal(TeamTaskStates.InReview, one.State);

        TaskFlow.Review(run, one, "3f9c2d1", approve: true, "");
        Assert.Equal(TeamTaskStates.Approved, one.State);
        TaskFlow.Land(one);
        TaskFlow.Landed(one, ok: true);

        Assert.Equal(TeamTaskStates.Landed, one.State);
        Assert.Null(one.Member);
        Assert.Equal([3], TaskFlow.ReadyNext(run).Select(t => t.Number));
    }

    [Fact]
    public void A_task_cannot_skip_review_or_land_unapproved()
    {
        var run = Run();
        TaskFlow.ApprovePlan(run);
        var one = run.Tasks[0];

        Assert.Throws<TeamRuleException>(() => TaskFlow.Land(one));
        TaskFlow.Start(one, "b1");
        Assert.Throws<TeamRuleException>(() => TaskFlow.Review(run, one, "abc1234", true, ""));
        Assert.Throws<TeamRuleException>(() => TaskFlow.Done(one, " ", "no commit"));
        TaskFlow.Done(one, "abc1234", "done");
        Assert.Throws<TeamRuleException>(() => TaskFlow.Land(one));
    }

    [Fact]
    public void A_review_is_of_the_reported_commit_only()
    {
        var run = Run();
        TaskFlow.ApprovePlan(run);
        var one = run.Tasks[0];
        TaskFlow.Start(one, "b1");
        TaskFlow.Done(one, "abc1234", "done");

        Assert.Throws<TeamRuleException>(() => TaskFlow.Review(run, one, "fff9999", true, ""));
        Assert.Throws<TeamRuleException>(() => TaskFlow.Review(run, one, "abc", true, ""));
    }

    [Fact]
    public void Sent_back_goes_to_the_builder_with_the_findings_and_counts_a_round()
    {
        var run = Run();
        TaskFlow.ApprovePlan(run);
        var one = run.Tasks[0];
        TaskFlow.Start(one, "b1");
        TaskFlow.Done(one, "abc1234", "done");
        TaskFlow.Review(run, one, "abc1234", approve: false, "Esc must close it");

        Assert.Equal(TeamTaskStates.SentBack, one.State);
        Assert.Equal("Esc must close it", one.Findings);
        Assert.Equal(1, one.Rounds);
        TaskFlow.Start(one, "b1");
        Assert.Equal(TeamTaskStates.Working, one.State);
    }

    [Fact]
    public void A_failed_check_on_landing_sends_it_back_with_why()
    {
        var run = Run();
        TaskFlow.ApprovePlan(run);
        var one = run.Tasks[0];
        TaskFlow.Start(one, "b1");
        TaskFlow.Done(one, "abc1234", "done");
        TaskFlow.Review(run, one, "abc1234", true, "");
        TaskFlow.Land(one);
        TaskFlow.Landed(one, ok: false, "npm run check failed");

        Assert.Equal(TeamTaskStates.SentBack, one.State);
        Assert.Equal("npm run check failed", one.Findings);
    }

    [Fact]
    public void A_question_blocks_the_task_until_it_is_answered_and_both_are_kept()
    {
        var one = new RunTask { Number = 2, State = TeamTaskStates.Working };
        TaskFlow.Block(one, "Where should it save?");
        Assert.Equal(TeamTaskStates.Blocked, one.State);
        TaskFlow.Answer(one, "Ask every time");

        Assert.Equal(TeamTaskStates.Working, one.State);
        Assert.Equal(["Q: Where should it save?", "A: Ask every time"], one.Answers);
    }

    [Fact]
    public void Ready_tasks_start_within_the_builders_at_once()
    {
        var run = Run(builders: 1);
        TaskFlow.ApprovePlan(run);

        Assert.Equal([1], TeamScheduler.ToStart(run).Select(t => t.Number));
        TaskFlow.Start(run.Tasks[0], "b1");
        Assert.Empty(TeamScheduler.ToStart(run));

        run.State = RunStates.Paused;
        TaskFlow.Fail(run.Tasks[0], "gave up");
        Assert.Empty(TeamScheduler.ToStart(run));
        run.State = RunStates.Running;
        Assert.Equal([2], TeamScheduler.ToStart(run).Select(t => t.Number));
    }

    [Fact]
    public void A_design_task_takes_the_designer_slot_not_a_builder_one()
    {
        var run = Run(builders: 1);
        run.Tasks.Add(new RunTask { Number = 5, Title = "Mock-ups", Role = TeamRoles.Designer });
        TaskFlow.ApprovePlan(run);

        Assert.Equal([1, 5], TeamScheduler.ToStart(run).Select(t => t.Number));
    }
}
