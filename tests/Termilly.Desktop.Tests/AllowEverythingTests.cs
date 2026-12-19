extern alias agent;

using System.Text.Json.Nodes;
using agent::Termilly.Agent;
using Termilly.Shared;

namespace Termilly.Desktop.Tests;

/// <summary>"Allow everything": Termilly's permission hook answers allow for a terminal that has it on, and only there.</summary>
public sealed class AllowEverythingTests
{
    private const string Flagged = "flagged";
    private const string Plain = "plain";
    private const string Bash = """{"tool_name":"Bash","tool_input":{"command":"ls"}}""";
    private static readonly TimeSpan Wait = TimeSpan.FromSeconds(5);

    private sealed record Heard(List<AgentEvent> Events, AgentHooks Hooks);

    /// <summary>A window that knows both terminals, with only <see cref="Flagged"/> allowing everything.</summary>
    private static Heard Listening(HookReply known = HookReply.Ok)
    {
        var allowed = new AllowEverythingTerminals();
        allowed.Set(Flagged, true);
        var events = new List<AgentEvent>();
        var hooks = new AgentHooks(e =>
        {
            lock (events)
            {
                events.Add(e);
            }
            return e.Pane is Flagged or Plain ? known : HookReply.Unknown;
        }, $"termilly-test-{Guid.NewGuid():N}", allowed: allowed);
        return new Heard(events, hooks);
    }

    private static Task<string?> Send(AgentHooks hooks, string pane, string hookEvent, string? payload = Bash, string agentId = AgentKinds.Claude) =>
        Task.Run(() => Protocol.Send(hooks.PipeName, Protocol.Message(pane, hookEvent, payload, agentId), Wait));

    [Fact]
    public async Task A_flagged_terminals_permission_request_is_answered_allow()
    {
        var heard = Listening();
        using var _ = heard.Hooks;

        Assert.Equal(HookReplies.Allow, await Send(heard.Hooks, Flagged, HookEvents.PermissionRequest));
        lock (heard.Events)
        {
            Assert.True(heard.Events.Single().Allowed);
        }
    }

    [Fact]
    public async Task Without_the_flag_and_for_other_events_the_reply_is_unchanged()
    {
        var heard = Listening();
        using var _ = heard.Hooks;

        Assert.Equal(HookReplies.Ok, await Send(heard.Hooks, Plain, HookEvents.PermissionRequest));
        Assert.Equal(HookReplies.Ok, await Send(heard.Hooks, Flagged, HookEvents.PreToolUse));
        Assert.Equal(HookReplies.Ok, await Send(heard.Hooks, Flagged, HookEvents.Stop, payload: null));
        Assert.Equal(HookReplies.Unknown, await Send(heard.Hooks, "other", HookEvents.PermissionRequest));
        lock (heard.Events)
        {
            Assert.DoesNotContain(heard.Events, e => e.Allowed);
        }
    }

    [Fact]
    public async Task Codex_approvals_are_not_answered_by_the_hook()
    {
        var heard = Listening();
        using var _ = heard.Hooks;

        Assert.Equal(HookReplies.Ok, await Send(heard.Hooks, Flagged, HookEvents.PermissionRequest, agentId: AgentKinds.Codex));
    }

    /// <summary>Copilot's hooks ask as Claude Code's do: a flagged terminal's Copilot is allowed the same way.</summary>
    [Fact]
    public async Task Copilots_permission_request_is_answered_allow_too()
    {
        var heard = Listening();
        using var _ = heard.Hooks;

        Assert.Equal(HookReplies.Allow, await Send(heard.Hooks, Flagged, HookEvents.PermissionRequest, agentId: AgentKinds.Copilot));
    }

    /// <summary>A question or a plan comes as a permission request too, but only the user can answer it.</summary>
    [Theory]
    [InlineData(AgentKinds.Claude, ClaudeTools.AskUserQuestion)]
    [InlineData(AgentKinds.Claude, ClaudeTools.ExitPlanMode)]
    [InlineData(AgentKinds.Copilot, CopilotTools.AskUser)]
    public async Task A_question_or_a_plan_waits_for_the_user_in_a_flagged_terminal(string agentId, string tool)
    {
        var heard = Listening();
        using var _ = heard.Hooks;
        var payload = new JsonObject { ["tool_name"] = tool, ["tool_input"] = new JsonObject() }.ToJsonString();

        Assert.Equal(HookReplies.Ok, await Send(heard.Hooks, Flagged, HookEvents.PermissionRequest, payload, agentId));
        lock (heard.Events)
        {
            var asked = heard.Events.Single();
            Assert.Equal(tool, asked.Tool);
            Assert.False(asked.Allowed);
            Assert.Equal(AgentStates.NeedsInput, AgentHooks.StateFor(asked));
        }
    }

    [Fact]
    public async Task A_terminal_the_window_does_not_know_is_not_allowed()
    {
        var heard = Listening(known: HookReply.Unknown);
        using var _ = heard.Hooks;

        Assert.Equal(HookReplies.Unknown, await Send(heard.Hooks, Flagged, HookEvents.PermissionRequest));
    }

    [Fact]
    public async Task Turned_off_the_terminal_is_asked_again()
    {
        var allowed = new AllowEverythingTerminals();
        allowed.Set(Flagged, true);
        allowed.Set(Flagged, false);
        using var hooks = new AgentHooks(_ => HookReply.Ok, $"termilly-test-{Guid.NewGuid():N}", allowed: allowed);

        Assert.Equal(HookReplies.Ok, await Send(hooks, Flagged, HookEvents.PermissionRequest));
        Assert.False(allowed.Allows(Flagged));
    }

    [Fact]
    public void An_allowed_permission_request_does_not_need_the_user()
    {
        var asked = new AgentEvent(Flagged, HookEvents.PermissionRequest, null, "Bash", null, null);

        Assert.Equal(AgentStates.NeedsInput, AgentHooks.StateFor(asked));
        Assert.Null(AgentHooks.StateFor(asked with { Allowed = true }));
    }

    // ---- What the hook prints ----

    [Fact]
    public void The_hook_prints_claudes_allow_decision_on_an_allow_reply()
    {
        var printed = HookDecision.For(AgentKinds.Claude, HookEvents.PermissionRequest, HookReplies.Allow);

        var decision = JsonNode.Parse(printed!)!["hookSpecificOutput"]!;
        Assert.Equal(HookEvents.PermissionRequest, decision["hookEventName"]!.GetValue<string>());
        Assert.Equal("allow", decision["decision"]!["behavior"]!.GetValue<string>());
    }

    /// <summary>Copilot reads its own answer: a behavior, without Claude Code's wrapping (tried on Copilot 1.0.125).</summary>
    [Fact]
    public void The_hook_prints_copilots_allow_decision_on_an_allow_reply()
    {
        var printed = HookDecision.For(AgentKinds.Copilot, HookEvents.PermissionRequest, HookReplies.Allow);

        Assert.Equal("allow", JsonNode.Parse(printed!)!["behavior"]!.GetValue<string>());
    }

    [Theory]
    [InlineData(AgentKinds.Copilot, HookEvents.PermissionRequest, HookReplies.Ok)]
    [InlineData(AgentKinds.OpenCode, HookEvents.PermissionRequest, HookReplies.Allow)]
    [InlineData(AgentKinds.Claude, HookEvents.PermissionRequest, HookReplies.Ok)]
    [InlineData(AgentKinds.Claude, HookEvents.PermissionRequest, HookReplies.Unknown)]
    [InlineData(AgentKinds.Claude, HookEvents.PermissionRequest, null)]
    [InlineData(AgentKinds.Claude, HookEvents.PostToolUse, HookReplies.SendEdit)]
    [InlineData(AgentKinds.Claude, HookEvents.PreToolUse, HookReplies.Allow)]
    [InlineData(AgentKinds.Codex, HookEvents.PermissionRequest, HookReplies.Allow)]
    public void Any_other_reply_prints_nothing(string agentId, string hookEvent, string? reply) =>
        Assert.Null(HookDecision.For(agentId, hookEvent, reply));
}
