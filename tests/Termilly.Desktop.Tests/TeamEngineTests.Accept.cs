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
    }
}
