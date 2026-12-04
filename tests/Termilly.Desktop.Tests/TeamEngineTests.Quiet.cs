using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>The page hears of a run only when something in it changed: members' hooks repeat, and each message redraws.</summary>
public sealed partial class TeamEngineTests
{
    [Fact]
    public void A_hook_that_changes_nothing_tells_the_page_nothing()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.AgentState("p-b1", "working", "s1", 0.5m);
        var before = _view.Changes;

        _engine.AgentState("p-b1", "working", "s1", 0.5m);
        _engine.AgentState("p-b1", "working", "s1", null);
        Assert.Equal(before, _view.Changes);

        _engine.AgentState("p-b1", "working", "s1", 0.7m);
        Assert.Equal(before + 1, _view.Changes);
    }

    [Fact]
    public void A_tick_with_nothing_due_tells_the_page_nothing()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        var before = _view.Changes;

        _engine.Tick();
        Assert.Equal(before, _view.Changes);
    }
}
