using System.IO;
using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>Allow everything: members run every command without asking, from the start or turned on mid-run.</summary>
public sealed partial class TeamEngineTests
{
    private TeamRun StartAllowingEverything() =>
        _engine.Start(new RunStart(BuiltInTeams.FullId, "Notepad pages can be saved as Markdown files", "D:/repo", "", "npm run check", Show: false, new RunTodo("todo1", "w1"), AllowEverything: true));

    [Fact]
    public void A_run_starts_with_allow_everything_off_and_its_members_ask()
    {
        var run = Start();

        Assert.False(run.AllowEverything);
        Assert.False(Assert.Single(_terms.Opened).AllowEverything);
    }

    [Fact]
    public void Allow_everything_from_the_start_starts_builders_with_it_and_never_the_reviewer()
    {
        var run = StartAllowingEverything();
        Assert.True(run.AllowEverything);
        _engine.ProposePlan(Opened(run, "p-orch"), [new("One", "", [], false), new("Two", "", [], false)], "");

        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, "3f9c2d1", "done", "");

        Assert.All(_terms.Opened.Where(l => l.Member != "reviewer"), l => Assert.True(l.AllowEverything));
        Assert.False(Assert.Single(_terms.Opened, l => l.Member == "reviewer").AllowEverything);
    }

    [Fact]
    public async Task Turning_allow_everything_on_starts_later_members_with_it_and_says_how_many_waited()
    {
        var run = Approved();
        _engine.AgentState("p-b1", AgentStates.NeedsInput, null, null);
        _engine.AgentState("p-b2", AgentStates.NeedsInput, null, null);
        _engine.AgentState("p-rev", AgentStates.NeedsInput, null, null);
        var before = _terms.Opened.Count;

        _engine.SetAllowEverything(run.Id, on: true);

        Assert.True(run.AllowEverything);
        var said = Assert.Single(run.Messages, m => m.Text.StartsWith("Allow everything is on", StringComparison.Ordinal));
        Assert.Equal((TeamParties.You, MessageKinds.Note, "Allow everything is on: 2 waiting commands allowed. Members no longer ask."), (said.From, said.Kind, said.Text));

        // Accepting #1 starts #3, which waited on it: its builder comes with Allow everything.
        _git.Next = Merged;
        await _engine.LandAsync(run.Id, 1);
        var later = _terms.Opened.Skip(before).ToList();
        Assert.NotEmpty(later);
        Assert.All(later, l => Assert.Equal(l.Member != "reviewer", l.AllowEverything));
    }

    [Fact]
    public void Turning_it_on_twice_says_so_once_and_off_stops_it_for_new_members()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);

        _engine.SetAllowEverything(run.Id, on: true);
        _engine.SetAllowEverything(run.Id, on: true);
        Assert.Single(run.Messages, m => m.Text.StartsWith("Allow everything is on", StringComparison.Ordinal));

        _engine.SetAllowEverything(run.Id, on: false);
        Assert.False(run.AllowEverything);
        var before = _terms.Opened.Count;
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, "3f9c2d1", "done", "");
        Assert.All(_terms.Opened.Skip(before), l => Assert.False(l.AllowEverything));
    }

    [Fact]
    public void Allow_everything_cannot_be_turned_on_once_the_run_is_over()
    {
        var run = Start();
        _engine.CloseGoal(run.Id);

        Assert.Throws<TeamRuleException>(() => _engine.SetAllowEverything(run.Id, on: true));
        Assert.False(run.AllowEverything);
    }

    [Fact]
    public void The_plan_and_questions_still_wait_for_you_with_allow_everything_on()
    {
        var run = StartAllowingEverything();
        _engine.ProposePlan(Opened(run, "p-orch"), [new("One", "", [], false)], "");

        Assert.Equal(RunStates.PlanReady, run.State);
        Assert.Contains(run.Inbox, i => i.Kind == InboxKinds.Plan && i.Answer is null);

        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.Report("p-b1", TeamEngine.Outcomes.Blocked, "", "", "Where should it save?");
        _clock.Now += TeamEngine.QuestionFallback;
        _engine.Tick();

        Assert.Contains(run.Inbox, i => i.Kind == InboxKinds.Question && i.Answer is null);
    }

    [Fact]
    public void An_approved_task_still_asks_you_to_accept_it_with_allow_everything_on()
    {
        var run = Approved();

        _engine.SetAllowEverything(run.Id, on: true);

        Assert.NotNull(Card(run, 1));
        Assert.Empty(_git.Landed);
    }

    [Fact]
    public void A_saved_run_keeps_allow_everything()
    {
        var run = StartAllowingEverything();

        var copy = System.Text.Json.JsonSerializer.Deserialize<TeamRun>(System.Text.Json.JsonSerializer.Serialize(run, TeamJson.Options), TeamJson.Options)!;

        Assert.True(copy.AllowEverything);
    }
}

public sealed class SavedGoalsAllowEverythingTests : IDisposable
{
    private readonly string _folder = Path.Combine(Path.GetTempPath(), "termilly-goals-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(_folder))
        {
            Directory.Delete(_folder, recursive: true);
        }
    }

    [Fact]
    public void A_saved_goal_remembers_allow_everything_and_an_older_one_has_it_off()
    {
        Directory.CreateDirectory(_folder);
        var path = Path.Combine(_folder, SavedGoalsFile.FileName);
        var goals = new SavedGoalsFile(path);

        goals.Save(new SavedGoal("g1", "Export", "Save pages as Markdown", AllowEverything: true));
        Assert.True(Assert.Single(goals.All()).AllowEverything);

        File.WriteAllText(path, """[{"id":"g2","name":"Old","goal":"x"}]""");
        Assert.False(Assert.Single(goals.All()).AllowEverything);
    }
}
