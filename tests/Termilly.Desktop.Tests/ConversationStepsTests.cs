using System.Globalization;
using System.IO;
using Termilly.Desktop.Conversations;
using Termilly.Shared;

namespace Termilly.Desktop.Tests;

/// <summary>The steps under a closed agent in the sidebar: its own prompts and commits, read from each agent's transcript.</summary>
public sealed class ConversationStepsTests : IDisposable
{
    private const string Session = "11111111-2222-3333-4444-555555555555";
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-steps-" + Guid.NewGuid().ToString("N"));

    public ConversationStepsTests() => Directory.CreateDirectory(_dir);

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private void Write(string relative, params string[] lines)
    {
        var path = Path.Combine(_dir, relative);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllLines(path, lines);
    }

    private static long Ms(string time) => DateTimeOffset.Parse($"2026-12-01T{time}Z", CultureInfo.InvariantCulture).ToUnixTimeMilliseconds();

    private IReadOnlyList<ConversationStep>? Read(string agent, string? worktree = null, long? since = null, long? opened = null) =>
        Found(agent, worktree, since, opened)?.Steps;

    private StepsFound? Found(string agent, string? worktree = null, long? since = null, long? opened = null) => Steps().Read(Request(agent, worktree, since, opened));

    private static StepsRequest Request(string agent, string? worktree = null, long? since = null, long? opened = null) => new(agent, Session, null, worktree, since, opened);

    private ConversationSteps Steps() => new(() =>
    [
        new ClaudeConversations(Path.Combine(_dir, "projects")), new CodexConversations(Path.Combine(_dir, "codex")), new CopilotConversations(Path.Combine(_dir, "copilot")),
    ]);

    private static string ClaudeSays(string text, string time) =>
        $$$"""{"type":"assistant","message":{"content":[{"type":"text","text":"{{{text}}}"}]},"timestamp":"2026-12-01T{{{time}}}Z"}""";

    private static string ClaudePrompt(string text, string time, string cwd = "/work") =>
        $$$"""{"type":"user","message":{"content":"{{{text}}}"},"timestamp":"2026-12-01T{{{time}}}Z","cwd":"{{{cwd}}}"}""";

    private static string ClaudeCommand(string id, string command, string time) =>
        $$$"""{"type":"assistant","message":{"content":[{"type":"tool_use","id":"{{{id}}}","name":"Bash","input":{"command":"{{{command}}}"}}]},"timestamp":"2026-12-01T{{{time}}}Z"}""";

    private static string ClaudeResult(string id, string time) =>
        $$$"""{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"{{{id}}}","content":""}]},"timestamp":"2026-12-01T{{{time}}}Z"}""";

    [Fact]
    public void A_commit_still_waiting_to_be_allowed_is_none_and_two_with_one_name_are_two()
    {
        Write($"projects/p/{Session}.jsonl",
            ClaudePrompt("go", "10:00:00"), ClaudeCommand("a", "git commit -m Fix", "10:01:00"), ClaudeResult("a", "10:01:01"),
            ClaudeCommand("b", "git commit -m Fix", "10:02:00"), ClaudeResult("b", "10:02:01"), ClaudeCommand("c", "git commit -m Asks", "10:03:00"));

        Assert.Equal([Ms("10:00:00"), Ms("10:01:00"), Ms("10:02:00")], Read(AgentKinds.Claude)!.Select(s => s.At!.Value));
    }

    [Fact]
    public void A_long_conversation_gives_its_newest_steps_and_says_how_many_there_are()
    {
        Write($"projects/p/{Session}.jsonl", Enumerable.Range(0, 250).Select(i => ClaudePrompt($"p{i}", $"10:{i / 60:00}:{i % 60:00}")).ToArray());

        var found = Found(AgentKinds.Claude)!;

        Assert.Equal((ConversationSteps.MostSteps, 250, "p249"), (found.Steps.Count, found.Total, found.Steps[^1].Text));
    }

    [Fact]
    public void Claude_gives_prompts_commits_and_stops_in_order_without_a_failed_commit_or_a_summary()
    {
        Write($"projects/p/{Session}.jsonl",
            ClaudePrompt("This session is being continued from a previous conversation that ran out of context.", "09:59:00"),
            ClaudePrompt(@"[Image #11] replace Git\nwith the branch", "10:00:00"),
            ClaudeCommand("a", @"npm test && git commit -qm \""Not made\""", "10:01:00"),
            """{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"a","is_error":true,"content":"x"}]},"timestamp":"2026-12-01T10:01:01Z"}""",
            ClaudeCommand("b", @"git add -A && git commit -qm \""Sidebar: the branch\"" -- src", "10:02:00"),
            ClaudeResult("b", "10:02:01"),
            """{"type":"api-request-blob","message":{"role":"assistant","content":[{"type":"tool_use","id":"c","name":"Bash","input":{"command":"git commit -m Copied"}}]}}""",
            ClaudePrompt("[Request interrupted by user]", "10:03:00"),
            ClaudePrompt(@"\n\n<pasted_content id=\""1\"">\nit still fails\n</pasted_content>", "10:04:00"));

        Assert.Equal(
            [("prompt", "replace Git", Ms("10:00:00")), ("commit", "Sidebar: the branch", Ms("10:02:00")), ("stopped", "", Ms("10:03:00")), ("prompt", "it still fails", Ms("10:04:00"))],
            Read(AgentKinds.Claude)!.Select(s => (s.Kind, s.Text, s.At!.Value)));
    }

    [Fact]
    public void A_copied_chat_has_only_what_came_after_it_was_copied()
    {
        Write($"projects/p/{Session}.jsonl",
            ClaudePrompt("the first chat's", "10:00:00"), ClaudeCommand("a", "git commit -m theirs", "10:01:00"), ClaudeResult("a", "10:01:01"),
            ClaudePrompt("its own", "11:00:00", "/work.worktrees/a"), ClaudeCommand("b", "git commit -m own", "11:01:00"), ClaudeResult("b", "11:01:01"));

        Assert.Equal(["its own", "own"], Read(AgentKinds.Claude, since: Ms("10:30:00"))!.Select(s => s.Text));
        Assert.Equal(["its own", "own"], Read(AgentKinds.Claude, worktree: "/work.worktrees/a", opened: Ms("10:30:00"))!.Select(s => s.Text));
        // Begun in its own worktree, and only reopened later: all of it is its own.
        Assert.Equal(4, Read(AgentKinds.Claude, worktree: "/work", opened: Ms("10:30:00"))!.Count);
        Assert.Equal(4, Read(AgentKinds.Claude, opened: Ms("10:30:00"))!.Count);
    }

    [Fact]
    public void Codex_and_Copilot_give_their_commits_and_stops_too()
    {
        Write($"codex/sessions/2026/12/01/rollout-2026-12-01T10-00-00-{Session}.jsonl",
            """{"timestamp":"2026-12-01T10:00:00Z","type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"go"}]}}""",
            """{"timestamp":"2026-12-01T10:01:00Z","type":"event_msg","payload":{"type":"item_completed","item":{"type":"CommandExecution","id":"a","parsed_cmd":[{"type":"unknown","cmd":"git commit -m \"Fails\""}],"exit_code":1}}}""",
            """{"timestamp":"2026-12-01T10:02:00Z","type":"event_msg","payload":{"type":"item_completed","item":{"type":"CommandExecution","id":"b","parsed_cmd":[{"type":"unknown","cmd":"git commit -m \"Works\"; git status"}],"exit_code":0}}}""",
            """{"timestamp":"2026-12-01T10:03:00Z","type":"event_msg","payload":{"type":"turn_aborted","turn_id":"t","reason":"interrupted"}}""");
        Write($"copilot/{Session}/events.jsonl",
            """{"type":"user.message","data":{"content":"go"},"timestamp":"2026-12-01T10:00:00Z"}""",
            """{"type":"tool.execution_start","data":{"toolCallId":"a","toolName":"bash","arguments":{"command":"git commit -m 'Fails'"}},"timestamp":"2026-12-01T10:01:00Z"}""",
            """{"type":"tool.execution_complete","data":{"toolCallId":"a","success":false},"timestamp":"2026-12-01T10:01:01Z"}""",
            """{"type":"tool.execution_start","data":{"toolCallId":"b","toolName":"bash","arguments":{"command":"git commit -m 'Works'"}},"timestamp":"2026-12-01T10:02:00Z"}""",
            """{"type":"tool.execution_complete","data":{"toolCallId":"b","success":true},"timestamp":"2026-12-01T10:02:01Z"}""",
            """{"type":"abort","data":{"reason":"user_initiated"},"timestamp":"2026-12-01T10:03:00Z"}""");

        (string, string)[] both = [("prompt", "go"), ("commit", "Works"), ("stopped", "")];
        Assert.Equal(both, Read(AgentKinds.Codex)!.Select(s => (s.Kind, s.Text)));
        Assert.Equal(both, Read(AgentKinds.Copilot)!.Select(s => (s.Kind, s.Text)));
    }

    [Fact]
    public void With_the_talk_each_whole_prompt_has_the_last_words_said_to_it()
    {
        Write($"projects/p/{Session}.jsonl",
            ClaudePrompt(@"[Image #1] first line\nsecond line", "10:00:00"), ClaudeSays("looking", "10:00:10"), ClaudeSays("fixed", "10:01:00"),
            ClaudePrompt("This session is being continued from a previous conversation that ran out of context.", "10:01:30"),
            ClaudeCommand("a", "git commit -m Fix", "10:02:00"), ClaudeResult("a", "10:02:01"), ClaudeSays("committed", "10:03:00"),
            ClaudePrompt("[Request interrupted by user]", "10:04:00"), ClaudePrompt("again", "10:05:00"));

        Assert.Equal(
            [("prompt", "first line\nsecond line"), ("commit", "Fix"), ("reply", "committed"), ("stopped", ""), ("prompt", "again")],
            Steps().ReadTalk(Request(AgentKinds.Claude))!.Steps.Select(s => (s.Kind, s.Text)));
        Assert.Equal(4, Steps().ReadTalk(Request(AgentKinds.Claude))!.Total);
        Assert.DoesNotContain(Read(AgentKinds.Claude)!, s => s.Kind == ConversationStepKinds.Reply);
    }

    [Fact]
    public void A_conversation_that_is_not_here_gives_nothing() => Assert.Null(Read(AgentKinds.Claude));

    [Theory]
    [InlineData("git commit -q -m \"One \\\"quoted\\\" `$thing\"", "One \"quoted\" $thing")]
    [InlineData("git -C \"D:/a b\" -c user.name=x commit -qam 'It''s here'", "It's here")]
    [InlineData("cd x; git commit --message=short", "short")]
    [InlineData("git commit -m \"Add --dry-run\"", "Add --dry-run")]
    [InlineData("git commit -m @'\nSubject\nMore\n'@", "Subject")]
    [InlineData("git commit -m \"$(cat <<'EOF'\nSubject \"here\"\n\nMore\nEOF\n)\"", "Subject \"here\"")]
    [InlineData("git add . &&\ngit commit -q -F - <<'EOF' && git log\nSubject\nEOF", "Subject")]
    public void A_commit_is_named_by_the_first_line_of_its_message(string command, string subject) => Assert.Equal([subject], CommitCommands.Subjects(command));

    [Theory]
    [InlineData("git commit -q --amend --no-edit && git log -m")]
    [InlineData("grep -rn 'git commit -m x' src")]
    [InlineData("git log --grep commit -m1")]
    [InlineData("git commit-tree abc -m x")]
    [InlineData("git commit --dry-run -m x")]
    public void What_only_names_a_commit_is_none(string command) => Assert.Empty(CommitCommands.Subjects(command));
}
