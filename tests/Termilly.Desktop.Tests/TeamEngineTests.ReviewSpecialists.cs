using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>Specialists that review: a plan row that is a second look at another task.</summary>
public sealed partial class TeamEngineTests
{
    private const string Safety = "Safety";
    private const string Wording = "Wording";
    private const string Built = "3f9c2d1";
    private const string Rebuilt = "8a1b2c3";

    private static PlannedTask Check(string who, params int[] after) => new($"{who} check", $"Look for {who}", after, false, Who: who);

    private static PlannedTask Code => new("Code", "", [], false);

    /// <summary>A run with #1 built by Builder 1 and a review row for each name, reported at <see cref="Built"/>.</summary>
    private TeamRun Reported(bool auto = false, params string[] reviewers)
    {
        _teams.Mine.Add(WithSpecialists(2, SpecialistSpec(Safety, TeamRoles.Reviewer), SpecialistSpec(Wording, TeamRoles.Reviewer)));
        var run = Start(OwnId);
        Opened(run, "p-orch");
        var names = reviewers.Length > 0 ? reviewers : [Safety];
        _engine.ProposePlan("p-orch", [Code, .. names.Select(n => Check(n, 1))], "");
        _engine.ApprovePlan(run.Id);
        _git.Next = Merged;
        if (auto)
        {
            _engine.SetAutoAccept(run.Id, true);
        }
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, Built, "done", "");
        return run;
    }

    private void Verdict(TeamRun run, string member, bool approve, string commit = Built, string findings = "")
    {
        _engine.MemberOpened(run.Id, member, $"p-{member}");
        _engine.Review($"p-{member}", commit, approve, findings);
    }

    private static string[] States(TeamRun run) => [.. run.Tasks.Select(t => t.State)];

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void A_task_is_approved_only_once_the_Reviewer_and_the_specialist_approved_it(bool auto)
    {
        var run = Reported(auto);
        Assert.Equal("reviewer", _terms.Opened[^1].Member);
        Verdict(run, "reviewer", approve: true);

        var launch = _terms.Opened[^1];
        Assert.Equal(("s1", true, run.Tasks[0].Folder), (launch.Member, launch.ReadOnly, launch.Folder));
        Assert.Contains($"You are the {Safety} in a Termilly agent team", launch.Prompt);
        Assert.Contains($"What you review it for: Look for {Safety}", launch.Prompt);
        Assert.Contains(DocsWay, launch.Prompt);
        Assert.Contains("call review_task", launch.Prompt);
        Assert.Equal([TeamTaskStates.InReview, TeamTaskStates.InReview], States(run));
        Assert.Empty(_git.Landed);
        Assert.Throws<TeamRuleException>(() => _engine.LandAsync(run.Id, 1).GetAwaiter().GetResult());

        Verdict(run, "s1", approve: true);

        Assert.Equal(auto ? TeamTaskStates.Landed : TeamTaskStates.Approved, run.Tasks[0].State);
        Assert.Equal(auto ? 1 : 0, _git.Landed.Count);
    }

    [Theory]
    [InlineData("reviewer")]
    [InlineData("s1")]
    public void A_send_back_by_either_reaches_the_builder_and_the_new_commit_needs_both(string by)
    {
        var run = Reported();
        if (by == "s1")
        {
            Verdict(run, "reviewer", approve: true);
        }

        Verdict(run, by, approve: false, findings: "Unsafe");

        var who = by == "s1" ? Safety : "Reviewer";
        Assert.Contains(run.Pending, p => p.Member == "b1" && p.Text.Contains($"{who}: Unsafe"));
        Assert.Equal([TeamTaskStates.Working, TeamTaskStates.Planned], States(run));

        _engine.Report("p-b1", TeamEngine.Outcomes.Done, Rebuilt, "fixed", "");
        Verdict(run, "reviewer", approve: true, Rebuilt);
        Assert.Equal(TeamTaskStates.InReview, run.Tasks[0].State);
        Verdict(run, "s1", approve: true, Rebuilt);
        Assert.Equal(TeamTaskStates.Approved, run.Tasks[0].State);
    }

    [Fact]
    public void Two_specialists_on_one_task_review_at_once_and_one_sending_back_stops_the_other()
    {
        var run = Reported(false, Safety, Wording);
        Verdict(run, "reviewer", approve: true);
        Assert.Equal(["s1", "s2"], _terms.Opened.TakeLast(2).Select(l => l.Member));
        _engine.MemberOpened(run.Id, "s2", "p-s2");

        Verdict(run, "s1", approve: false, findings: "No");

        Assert.Contains("p-s2", _terms.Closed);
        Assert.Null(run.Members.First(m => m.Id == "s2").Task);

        _engine.Report("p-b1", TeamEngine.Outcomes.Done, Rebuilt, "fixed", "");
        Verdict(run, "reviewer", approve: true, Rebuilt);
        Verdict(run, "s2", approve: true, Rebuilt);
        Assert.Equal(TeamTaskStates.InReview, run.Tasks[0].State);
        Verdict(run, "s1", approve: true, Rebuilt);
        Assert.Equal(TeamTaskStates.Approved, run.Tasks[0].State);
    }

    [Fact]
    public void A_terminal_that_opens_after_its_review_was_called_off_is_closed()
    {
        var run = Reported(false, Safety, Wording);
        Verdict(run, "reviewer", approve: true);
        var late = _terms.Opened.Last(l => l.Member == "s2").Launch;
        Verdict(run, "s1", approve: false, findings: "No");

        _engine.MemberOpened(run.Id, "s2", "p-late", late);

        Assert.Contains("p-late", _terms.Closed);
        Assert.Null(run.Members.First(m => m.Id == "s2").Pane);

        _engine.Report("p-b1", TeamEngine.Outcomes.Done, Rebuilt, "fixed", "");
        Verdict(run, "reviewer", approve: true, Rebuilt);
        _engine.MemberOpened(run.Id, "s2", "p-later", late);
        Assert.Contains("p-later", _terms.Closed);
        Verdict(run, "s2", approve: true, Rebuilt);
    }

    [Fact]
    public void A_terminal_that_opens_after_Close_for_now_is_closed_and_Resume_opens_the_review_again()
    {
        var run = Reported();
        Verdict(run, "reviewer", approve: true);
        var late = _terms.Opened[^1].Launch;
        _engine.CloseForNow(run.Id);

        _engine.MemberOpened(run.Id, "s1", "p-late", late);

        Assert.Contains("p-late", _terms.Closed);
        Assert.Throws<TeamRuleException>(() => _engine.Review("p-late", Built, true, ""));
        var before = _terms.Opened.Count;
        _engine.Resume(run.Id);
        Assert.Single(_terms.Opened.Skip(before), l => l.Member == "s1");
        Verdict(run, "s1", approve: true);
        Assert.Equal(TeamTaskStates.Approved, run.Tasks[0].State);
    }

    [Fact]
    public async Task The_review_row_follows_its_task_through_accept_and_Undo()
    {
        _teams.Mine.Add(WithSpecialists(2, SpecialistSpec(Safety, TeamRoles.Reviewer)));
        var run = Start(OwnId);
        Opened(run, "p-orch");
        _engine.ProposePlan("p-orch", [Code, Check(Safety, 1), new("Next", "", [2], false)], "");
        _engine.ApprovePlan(run.Id);
        Assert.Single(_git.Worktrees);
        _git.Next = Merged;
        _engine.SetAutoAccept(run.Id, true);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, Built, "done", "");
        Verdict(run, "reviewer", approve: true);
        Verdict(run, "s1", approve: true);
        await Task.Yield();

        Assert.Equal([TeamTaskStates.Landed, TeamTaskStates.Landed, TeamTaskStates.Working], States(run));

        _engine.UndoAccept(run.Id, 1);

        Assert.Equal([TeamTaskStates.Approved, TeamTaskStates.InReview], States(run).Take(2));
    }

    [Fact]
    public void Looks_done_holds_once_the_reviewed_task_is_accepted()
    {
        var run = Reported(auto: true);
        Verdict(run, "reviewer", approve: true);
        Verdict(run, "s1", approve: true);

        _engine.Done("p-orch", "All in");

        Assert.NotNull(run.Summary);
    }

    [Fact]
    public void Without_a_Reviewer_the_specialist_starts_at_once()
    {
        var team = WithSpecialists(2, SpecialistSpec(Safety, TeamRoles.Reviewer));
        _teams.Mine.Add(team with { Members = [.. team.Members.Where(m => m.Specialist is not null || m.Role != TeamRoles.Reviewer)] });
        var run = Start(OwnId);
        Opened(run, "p-orch");
        _engine.ProposePlan("p-orch", [Code, Check(Safety, 1)], "");
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");

        _engine.Report("p-b1", TeamEngine.Outcomes.Done, Built, "done", "");

        Assert.Equal("s1", _terms.Opened[^1].Member);
        Assert.Equal(TeamTaskStates.InReview, run.Tasks[0].State);
    }

    [Fact]
    public void A_specialist_does_one_review_at_a_time_while_others_review()
    {
        _teams.Mine.Add(WithSpecialists(2, SpecialistSpec(Safety, TeamRoles.Reviewer)));
        var run = Start(OwnId);
        Opened(run, "p-orch");
        _engine.ProposePlan("p-orch", [Code, new("More", "", [], false), Check(Safety, 1), Check(Safety, 2)], "");
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.MemberOpened(run.Id, "b2", "p-b2");
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, Built, "done", "");
        _engine.Report("p-b2", TeamEngine.Outcomes.Done, Rebuilt, "done", "");
        Verdict(run, "reviewer", approve: true);

        Assert.Equal([1, 2], run.Members.Where(m => m.Role == TeamRoles.Reviewer).Select(m => m.Task!.Value).Order());

        Verdict(run, "reviewer", approve: true, Rebuilt);
        Assert.Equal(1, run.Members.First(m => m.Id == "s1").Task);
        Verdict(run, "s1", approve: true);
        Assert.Equal(2, run.Members.First(m => m.Id == "s1").Task);
    }

    [Fact]
    public void An_approval_keeps_the_send_back_notes_for_the_specialist_to_check()
    {
        var run = Reported();
        Verdict(run, "reviewer", approve: true);
        Verdict(run, "s1", approve: false, findings: "Unsafe");
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, Rebuilt, "fixed", "");

        Verdict(run, "reviewer", approve: true, Rebuilt);

        Assert.Contains($"{Safety}: Unsafe", _terms.Opened[^1].Prompt);
    }

    [Fact]
    public void A_quiet_review_specialist_is_not_put_to_sleep()
    {
        var run = Reported();
        Verdict(run, "reviewer", approve: true);
        _engine.MemberOpened(run.Id, "s1", "p-s1");
        _engine.AgentState("p-s1", AgentStates.Done, "session-s1", null);

        _clock.Now += TimeSpan.FromMinutes(run.Team.SleepAfterMinutes + 1);
        _engine.Tick();

        Assert.DoesNotContain("p-s1", _terms.Closed);
    }

    [Theory]
    [InlineData("closed")]
    [InlineData("restart")]
    [InlineData("resume")]
    public void A_review_cut_off_starts_again(string how)
    {
        var run = Reported();
        Verdict(run, "reviewer", approve: true);
        _engine.MemberOpened(run.Id, "s1", "p-s1");
        var before = _terms.Opened.Count;

        switch (how)
        {
            case "closed":
                _engine.PaneClosed("p-s1");
                break;
            case "restart":
                _engine.AfterRestart();
                break;
            default:
                _engine.CloseForNow(run.Id);
                _engine.Resume(run.Id);
                break;
        }

        var again = Assert.Single(_terms.Opened.Skip(before), l => l.Member == "s1");
        Assert.Contains($"What you review it for: Look for {Safety}", again.Prompt);
        Verdict(run, "s1", approve: true);
        Assert.Equal(TeamTaskStates.Approved, run.Tasks[0].State);
    }

    [Theory]
    [InlineData(new int[0], "name exactly one task in its after")]
    [InlineData(new[] { 1, 2 }, "name exactly one task in its after")]
    [InlineData(new[] { 5 }, "#5 isn't an earlier task")]
    [InlineData(new[] { 2 }, "#2 is a design, which you pick yourself")]
    [InlineData(new[] { 3 }, "#3 is a review itself")]
    public void A_review_of_anything_but_one_built_task_is_refused(int[] after, string why)
    {
        _teams.Mine.Add(WithSpecialists(2, SpecialistSpec(Safety, TeamRoles.Reviewer)));
        var run = Start(OwnId);
        Opened(run, "p-orch");

        var refused = Assert.Throws<TeamRuleException>(() => _engine.ProposePlan("p-orch", [Code, new("Menu", "", [], true), Check(Safety, 1), Check(Safety, after)], ""));

        Assert.Equal($"\"{Safety} check\" is a review by {Safety}, of one earlier task that gets built: {why}.", refused.Message);
        Assert.Empty(run.Tasks);
    }
}
