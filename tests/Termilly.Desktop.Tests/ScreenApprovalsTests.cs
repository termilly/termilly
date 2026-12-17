using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;
using Termilly.Shared;

namespace Termilly.Desktop.Tests;

/// <summary>Codex 0.177's code mode asks for a command with no PermissionRequest hook: the page reads it off the screen.</summary>
public sealed class ScreenApprovalsTests
{
    [Fact]
    public void An_approval_on_screen_is_heard_as_the_hook_would_be_and_needs_the_user()
    {
        var e = ScreenApprovals.EventOf(new FromPage.ScreenAsked("pane-1", AgentKinds.Codex, "s1", "npm test", Asking: true));

        Assert.NotNull(e);
        Assert.Equal((HookEvents.PermissionRequest, "s1", AgentKinds.Codex, "npm test"), (e.Event, e.Session, e.Agent, e.Command));
        Assert.Equal(AgentStates.NeedsInput, AgentHooks.StateFor(e));
    }

    [Fact]
    public void Its_going_is_the_agent_working_on_with_no_tool_named()
    {
        var e = ScreenApprovals.EventOf(new FromPage.ScreenAsked("pane-1", AgentKinds.Codex, "s1"));

        Assert.NotNull(e);
        Assert.Null(e.Tool);
        Assert.Equal(AgentStates.Working, AgentHooks.StateFor(e));
    }

    /// <summary>Copilot asks for a path outside its folders in a dialog, with no hook: heard the same way.</summary>
    [Fact]
    public void A_dialog_Copilot_shows_is_heard_as_its_hook_would_be()
    {
        var e = ScreenApprovals.EventOf(new FromPage.ScreenAsked("pane-1", AgentKinds.Copilot, "s1", null, Asking: true));

        Assert.NotNull(e);
        Assert.Equal((HookEvents.PermissionRequest, AgentKinds.Copilot), (e.Event, e.Agent));
        Assert.Equal(AgentStates.NeedsInput, AgentHooks.StateFor(e));
    }

    [Theory]
    [InlineData(AgentKinds.Claude)]
    [InlineData(AgentKinds.OpenCode)]
    [InlineData("")]
    [InlineData("someone")]
    public void An_agent_whose_hooks_report_approvals_is_never_spoken_for(string agent) =>
        Assert.Null(ScreenApprovals.EventOf(new FromPage.ScreenAsked("pane-1", agent, null, "npm test", Asking: true)));

    [Fact]
    public void A_command_too_long_to_be_asked_about_is_dropped() =>
        Assert.Null(ScreenApprovals.EventOf(new FromPage.ScreenAsked("pane-1", AgentKinds.Codex, null,
            new string('x', HookMessage.MaxAskedCommand + 1), Asking: true)));
}
