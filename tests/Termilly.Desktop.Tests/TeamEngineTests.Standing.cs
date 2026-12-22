using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>Runs Implement's window sets up: a team of its own, your subtasks, reviewers on every task, and rounds.</summary>
public sealed partial class TeamEngineTests
{
    private const string First = "First eyes";
    private const string Second = "Second eyes";

    private static TeamMemberSpec Standing(string name) =>
        new(TeamRoles.Reviewer, TeamAgents.Codex, "", TeamStarts.PerCommit, "Look for bugs.", Specialist: new Specialist(name, EveryTask: true), Effort: "high");

    private static TeamMemberSpec Doer(string name) =>
        new(TeamRoles.Builder, TeamAgents.Codex, "gpt", TeamStarts.PerTask, "Do it.", Specialist: new Specialist(name));

    private static TeamDefinition Crew(ReviewRules? rules, params TeamMemberSpec[] more) =>
        new("", "Claude Code", [new(TeamRoles.Builder, TeamAgents.Claude, "opus", TeamStarts.PerTask, Effort: "max"), .. more], new TeamAsks(false, false), 2, 0, 0, Reviews: rules);

    private TeamRun StartOwn(TeamDefinition team, params PlannedStep[] plan)
    {
        _git.Next = Merged;
        return _engine.Start(new RunStart("", "Build it", "D:/repo", "main", "", Show: false, null, Team: team, Plan: plan, Branch: "feature/mine", AllowEdits: true));
    }

    private void Builds(TeamRun run, string member, string commit = Built)
    {
        _engine.MemberOpened(run.Id, member, $"p-{member}");
        _engine.Report($"p-{member}", TeamEngine.Outcomes.Done, commit, "done", "");
    }

    [Fact]
    public void Your_subtasks_start_at_once_each_with_its_own_agent_on_the_branch_you_named()
    {
        var run = StartOwn(Crew(null, Doer("Subtask 2")), new("One"), new("Two", Who: "Subtask 2"), new("Three"));

        Assert.Equal("feature/mine", run.TeamBranch);
        Assert.Equal(["One", "Two", "Three"], run.Tasks.Select(t => t.Title));
        Assert.Equal([TeamTaskStates.Working, TeamTaskStates.Working, TeamTaskStates.Ready], States(run));
        Assert.Equal([(TeamAgents.Claude, "opus", "max", true), (TeamAgents.Codex, "gpt", "", true)],
            _terms.Opened.Select(o => (o.Agent, o.Model, o.Effort, o.AllowEdits)));
    }

    [Fact]
    public void A_subtask_for_a_member_there_isnt_is_refused() =>
        Assert.Throws<TeamRuleException>(() => StartOwn(Crew(null), new PlannedStep("One", Who: "Nobody")));

    [Fact]
    public void A_reviewer_on_every_task_reviews_the_goal_of_a_run_without_a_plan()
    {
        var run = StartOwn(Crew(null, Standing(First)));

        Assert.Equal([TeamRoles.Builder, TeamRoles.Reviewer], run.Tasks.Select(t => t.Role));
        Builds(run, "b1");
        Assert.Equal((true, false, "high"), (_terms.Opened[^1].ReadOnly, _terms.Opened[^1].AllowEdits, _terms.Opened[^1].Effort));
        Verdict(run, "s1", approve: true);
        Assert.Equal(TeamTaskStates.Landed, run.Tasks[0].State);
    }

    [Fact]
    public void All_must_agree_unless_one_is_enough()
    {
        var all = StartOwn(Crew(null, Standing(First), Standing(Second)));
        Builds(all, "b1");
        Verdict(all, "s1", approve: true);
        Assert.Equal(TeamTaskStates.InReview, all.Tasks[0].State);
        _engine.Delete(all.Id);

        var one = StartOwn(Crew(new ReviewRules(OneIsEnough: true), Standing(First), Standing(Second)));
        Builds(one, "b1");
        Verdict(one, "s1", approve: false, findings: "Unsafe");
        Assert.Equal(TeamTaskStates.InReview, one.Tasks[0].State);
        Verdict(one, "s2", approve: true);
        Assert.Equal(TeamTaskStates.Landed, one.Tasks[0].State);
    }

    [Fact]
    public void Where_one_is_enough_a_task_goes_back_once_everyone_sent_it_back_with_all_they_found()
    {
        var run = StartOwn(Crew(new ReviewRules(OneIsEnough: true), Standing(First), Standing(Second)));
        Builds(run, "b1");
        Verdict(run, "s1", approve: false, findings: "Unsafe");
        Verdict(run, "s2", approve: false, findings: "Slow");

        Assert.Equal((TeamTaskStates.Working, 1), (run.Tasks[0].State, run.Tasks[0].ReviewRounds));
        Assert.Contains("Unsafe", run.Tasks[0].Findings);
        Assert.Contains("Slow", run.Tasks[0].Findings);
    }

    [Fact]
    public void After_its_last_round_a_task_waits_for_you()
    {
        var run = StartOwn(Crew(new ReviewRules(MostRounds: 2), Standing(First)));
        Builds(run, "b1");
        Verdict(run, "s1", approve: false, findings: "Unsafe");
        Assert.Equal(TeamTaskStates.Working, run.Tasks[0].State);
        Builds(run, "b1", Rebuilt);
        Verdict(run, "s1", approve: false, Rebuilt, "Still unsafe");

        Assert.Equal(TeamTaskStates.Approved, run.Tasks[0].State);
        var ask = Assert.Single(run.Inbox, i => i is { Kind: InboxKinds.Land, Answer: null });
        Assert.Contains("after 2 review rounds", ask.Text);
        Assert.Empty(_git.Landed);
    }

    [Fact]
    public void Reviewed_at_the_end_the_subtasks_go_in_and_a_last_task_is_reviewed_as_a_whole()
    {
        var run = StartOwn(Crew(new ReviewRules(AtEnd: true), Standing(First)), new("One"), new("Two"));

        Assert.Equal([false, false, true, false], run.Tasks.Select(t => t.Whole));
        Builds(run, "b1");
        Builds(run, "b2");
        Assert.Equal([TeamTaskStates.Landed, TeamTaskStates.Landed, TeamTaskStates.Working, TeamTaskStates.Planned], States(run));
        Builds(run, run.Tasks[2].Member!, Rebuilt);
        Assert.Contains("git diff main...HEAD", _terms.Opened[^1].Prompt);
        Verdict(run, "s1", approve: true, Rebuilt);
        Assert.Equal(TeamTaskStates.Landed, run.Tasks[2].State);
    }
}
