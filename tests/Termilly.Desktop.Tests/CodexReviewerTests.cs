extern alias agent;

using System.IO;
using agent::Termilly.Agent;
using Termilly.Shared;

namespace Termilly.Desktop.Tests;

/// <summary>
/// Codex set to let its own reviewer approve (approvals_reviewer: auto_review) sends the same PermissionRequest as when it
/// asks the user, and goes on by itself seconds later: nobody is asked, so the terminal doesn't need the user.
/// </summary>
public sealed class CodexReviewerTests : IDisposable
{
    private const string Session = "01a2bbd7-9e50-7fa2-a167-263966fb4a3b";
    private const string Bash = """{"session_id":"01a2bbd7-9e50-7fa2-a167-263966fb4a3b","tool_name":"Bash","tool_input":{"command":"ls"}}""";
    private static readonly TimeSpan Wait = TimeSpan.FromSeconds(5);

    private readonly string _folder = Directory.CreateTempSubdirectory("termilly-reviewer-").FullName;

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    private static string Turn(string reviewer) =>
        $$$"""{"timestamp":"2026-12-28T10:24:00Z","type":"turn_context","payload":{"approval_policy":"on-request","approvals_reviewer":"{{{reviewer}}}"}}""";

    private static string Applied(string reviewer) =>
        $$$$"""{"type":"event_msg","payload":{"type":"thread_settings_applied","thread_settings":{"approvals_reviewer":"{{{{reviewer}}}}"}}}""";

    private string Rollout(params string[] lines)
    {
        var path = Path.Combine(_folder, $"rollout-2026-12-28T09-49-59-{Session}.jsonl");
        File.WriteAllLines(path, lines);
        return path;
    }

    [Theory]
    [InlineData("auto_review", true)]
    [InlineData("guardian_subagent", true)]
    [InlineData("user", false)]
    [InlineData("someone", false)]
    public void The_turns_reviewer_says_who_approves(string reviewer, bool itself) =>
        Assert.Equal(itself, CodexReviewer.Decides(Rollout(Turn(reviewer), """{"type":"event_msg","payload":{"type":"token_count"}}""")));

    [Fact]
    public void The_last_turn_counts_not_an_earlier_one()
    {
        Assert.False(CodexReviewer.Decides(Rollout(Turn("auto_review"), Turn("user"))));
        Assert.True(CodexReviewer.Decides(Rollout(Turn("user"), Turn("auto_review"))));
    }

    [Fact]
    public void A_last_turn_that_names_no_reviewer_asks_the_user() =>
        Assert.False(CodexReviewer.Decides(Rollout(Turn("auto_review"), """{"type":"turn_context","payload":{"approval_policy":"on-request"}}""")));

    [Fact]
    public void Switched_during_a_turn_the_user_is_asked_unless_both_say_the_reviewer()
    {
        Assert.False(CodexReviewer.Decides(Rollout(Turn("auto_review"), Applied("user"))));
        Assert.False(CodexReviewer.Decides(Rollout(Turn("user"), Applied("auto_review"))));
        Assert.True(CodexReviewer.Decides(Rollout(Turn("auto_review"), Applied("auto_review"))));
    }

    [Fact]
    public void Text_that_only_mentions_the_setting_says_nothing()
    {
        const string said = """{"type":"response_item","payload":{"type":"message","text":"\"turn_context\" with \"approvals_reviewer\": \"auto_review\""}}""";
        Assert.False(CodexReviewer.Decides(Rollout(Turn("user"), said)));
        Assert.False(CodexReviewer.Decides(Rollout(said)));
    }

    /// <summary>A long turn has megabytes after its settings, a picture's line among them; a line may still be half written.</summary>
    [Fact]
    public void It_is_found_far_back_in_a_long_turn()
    {
        var picture = $$$"""{"type":"response_item","payload":{"image":"{{{new string('A', 9 << 20)}}}"}}""";
        var small = Enumerable.Repeat("""{"type":"event_msg","payload":{"type":"token_count"}}""", 5000);
        var path = Rollout([Turn("user"), Turn("auto_review"), picture, .. small]);
        File.AppendAllText(path, """{"type":"turn_con""");

        Assert.True(CodexReviewer.Decides(path));
    }

    [Fact]
    public void With_no_file_the_user_is_asked()
    {
        Assert.False(CodexReviewer.Decides(null));
        Assert.False(CodexReviewer.Decides(Path.Combine(_folder, "none.jsonl")));
        Assert.False(CodexReviewer.Decides(Rollout()));
    }

    [Theory]
    [InlineData("auto_review", AgentKinds.Codex, null)]
    [InlineData("user", AgentKinds.Codex, AgentStates.NeedsInput)]
    [InlineData("auto_review", AgentKinds.Claude, AgentStates.NeedsInput)]
    public async Task Only_what_Codexs_reviewer_decides_leaves_the_terminal_working(string reviewer, string agentId, string? state)
    {
        Rollout(Turn(reviewer));
        var readers = new AgentSessionReaders([new AgentSessions(AgentDefinitions.Codex)
        {
            DecidesItself = session => CodexReviewer.Decides(CodexFiles.FindRollout(_folder, session)),
        }]);
        var heard = new TaskCompletionSource<AgentEvent>();
        using var hooks = new AgentHooks(readers.MarkSelfReviewed(e => { heard.TrySetResult(e); return HookReply.Ok; }), $"termilly-test-{Guid.NewGuid():N}");

        var reply = await Task.Run(() => Protocol.Send(hooks.PipeName, Protocol.Message("pane", HookEvents.PermissionRequest, Bash, agentId), Wait));

        var e = await heard.Task.WaitAsync(Wait);
        Assert.Equal(HookReplies.Ok, reply);
        Assert.Equal(state, AgentHooks.StateFor(e));
        Assert.False(e.Allowed);
    }
}
