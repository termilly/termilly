using System.Text;
using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;

namespace Termilly.Desktop.Tests;

/// <summary>GitHub Copilot's events.jsonl as the compact view's lines (Features/CompactCopilot.cs), from events Copilot 1.0.126 wrote.</summary>
public sealed class CompactCopilotTests
{
    private static List<CompactLine> Lines(params string[] events)
    {
        var log = new CompactLog();
        ICompactReader reader = new CompactCopilot();
        foreach (var line in events)
        {
            reader.Read(Encoding.UTF8.GetBytes(line), log);
        }
        reader.Settle(log);
        return log.All().ToList();
    }

    private static string Event(string type, string time, string data) => $$$"""{"type":"{{{type}}}","data":{{{data}}},"timestamp":"2026-12-14T22:{{{time}}}Z"}""";

    private const string Start = """{"type":"session.start","data":{"sessionId":"s","context":{"cwd":"D:\\work\\app"}},"timestamp":"2026-12-14T22:12:09.158Z"}""";

    private static string Prompt(string time, string text) =>
        Event("user.message", time, $$$"""{"content":"{{{text}}}","messageId":"u-{{{text}}}","interactionId":"i1","transformedContent":"<wrapped>"}""");

    private static string Said(string time, string text, string phase) =>
        Event("assistant.message", time, $$$"""{"messageId":"a-{{{text}}}","content":"{{{text}}}","toolRequests":[],"interactionId":"i1","turnId":"1","phase":"{{{phase}}}"}""");

    private static string ToolStart(string time, string id, string name, string args, string extra = "") =>
        Event("tool.execution_start", time, $$$"""{"toolCallId":"{{{id}}}","toolName":"{{{name}}}","arguments":{{{args}}},"turnId":"0"{{{extra}}}}""");

    private static string ToolDone(string time, string id, bool ok, string content, string extra = "") =>
        Event("tool.execution_complete", time, $$$"""{"toolCallId":"{{{id}}}","success":{{{(ok ? "true" : "false")}}},"result":{"content":"{{{content}}}"}{{{extra}}}}""");

    [Fact]
    public void A_prompt_an_answer_and_the_end_of_the_turn_with_how_long_it_took()
    {
        var lines = Lines(Start, Prompt("12:40.000", "Say hi"), Said("12:41.000", "Hi.", "final_answer"),
            Event("assistant.turn_end", "12:43.500", """{"turnId":"1"}"""));

        Assert.Equal(
            [(CompactKinds.Prompt, "Say hi", (bool?)null), (CompactKinds.Reply, "Hi.", true), (CompactKinds.End, "", null)],
            lines.Select(l => (l.Kind, l.Text, l.Final)));
        Assert.Equal("3s", lines[^1].Detail);
    }

    [Fact]
    public void Words_between_tools_are_not_the_answer_and_do_not_end_the_turn()
    {
        var lines = Lines(Start, Prompt("12:40.000", "Look"), Said("12:41.000", "Looking.", "commentary"),
            Event("assistant.turn_end", "12:42.000", """{"turnId":"0"}"""));

        Assert.Equal([CompactKinds.Prompt, CompactKinds.Reply], lines.Select(l => l.Kind));
        Assert.Equal(false, lines[1].Final);
    }

    [Fact]
    public void A_shell_command_runs_then_says_how_it_went_without_its_closing_line()
    {
        var running = Lines(Start, ToolStart("12:50.000", "c1", "powershell", """{"command":"dotnet test"}"""));
        Assert.Equal((CompactVerbs.Test, "dotnet test", false), (running[0].Verb, running[0].Text, running[0].Done));

        var done = Lines(Start, ToolStart("12:50.000", "c1", "powershell", """{"command":"echo hi"}"""),
            ToolDone("12:52.000", "c1", true, "hi\\n<shellId: 0 completed with exit code 0>", ""","shellExecution":{"exitCode":0}"""));
        var line = Assert.Single(done);
        Assert.Equal((CompactVerbs.Run, "1 line", true, false), (line.Verb, line.Detail, line.Done, line.Failed));
        Assert.Equal("hi", line.Step?.Output);
        Assert.Equal("2.0s", line.Step?.Took);
    }

    [Fact]
    public void A_command_that_exits_non_zero_failed()
    {
        var line = Assert.Single(Lines(Start, ToolStart("12:50.000", "c1", "powershell", """{"command":"make"}"""),
            ToolDone("12:51.000", "c1", true, "boom\\n<shellId: 0 completed with exit code 2>", ""","shellExecution":{"exitCode":2}""")));
        Assert.Equal(("failed", true), (line.Detail, line.Failed));
    }

    [Fact]
    public void A_file_viewed_is_a_read_of_its_path_in_the_folder_with_its_lines_counted()
    {
        var line = Assert.Single(Lines(Start, ToolStart("12:50.000", "v1", "view", """{"path":"D:\\work\\app\\src\\a.cs"}"""),
            ToolDone("12:50.100", "v1", true, "1\\n2\\n3")));
        Assert.Equal((CompactVerbs.Read, "src/a.cs", "3 lines"), (line.Verb, line.Text, line.Detail));
    }

    [Fact]
    public void A_patch_is_a_line_per_file_new_ones_written_and_changed_ones_counted()
    {
        const string Patch = "*** Begin Patch\\n*** Add File: made.txt\\n+yes\\n+no\\n*** Update File: a.cs\\n@@\\n-x\\n+y\\n+z\\n*** Delete File: old.txt\\n*** End Patch\\n";
        var lines = Lines(Start, ToolStart("12:50.000", "p1", "apply_patch", $"\"{Patch}\""), ToolDone("12:50.500", "p1", true, "ok"));

        Assert.Equal(
            [(CompactVerbs.Write, "made.txt", "new · 2 lines"), (CompactVerbs.Edit, "a.cs", "+2 -1"), (CompactVerbs.Edit, "old.txt", "deleted")],
            lines.Select(l => (l.Verb, l.Text, l.Detail)));
        Assert.Contains("+y", lines[1].Step?.Diff);
    }

    [Fact]
    public void A_patch_that_was_denied_failed_on_each_file()
    {
        const string Patch = "*** Begin Patch\\n*** Add File: made.txt\\n+yes\\n*** End Patch\\n";
        var line = Assert.Single(Lines(Start, ToolStart("12:50.000", "p1", "apply_patch", $"\"{Patch}\""), ToolDone("12:50.100", "p1", false, "denied")));
        Assert.Equal(("failed", true), (line.Detail, line.Failed));
    }

    [Fact]
    public void An_MCP_tool_names_its_server_and_a_web_fetch_its_address()
    {
        var lines = Lines(Start,
            ToolStart("12:50.000", "m1", "termilly-list_tasks", "{}", ""","mcpServerName":"termilly","mcpToolName":"list_tasks" """.TrimEnd()),
            ToolDone("12:50.100", "m1", true, "[]"),
            ToolStart("12:51.000", "w1", "web_fetch", """{"url":"https://wttr.in/Nis"}"""),
            ToolDone("12:51.500", "w1", true, "sunny"));

        Assert.Equal([(CompactVerbs.Mcp, "termilly: list_tasks"), (CompactVerbs.Web, "https://wttr.in/Nis")], lines.Select(l => (l.Verb, l.Text)));
    }

    [Fact]
    public void A_question_to_the_user_is_a_line_with_what_was_answered()
    {
        var line = Assert.Single(Lines(Start, ToolStart("12:50.000", "q1", "ask_user", """{"message":"Which city?"}"""),
            ToolDone("12:59.000", "q1", true, "User responded: Nis")));
        Assert.Equal((CompactVerbs.Ask, "Which city?", "User responded: Nis"), (line.Verb, line.Text, line.Detail));
    }

    [Fact]
    public void An_abort_is_the_user_stopping_the_turn_and_the_rest_of_the_events_are_passed_over()
    {
        var lines = Lines(Start, Event("session.info", "12:10.000", """{"message":"x"}"""), Event("abort", "12:20.000", """{"reason":"user_initiated"}"""),
            "not json at all", Event("hook.start", "12:21.000", """{"hookType":"userPromptSubmitted"}"""));
        Assert.Equal([CompactKinds.Interrupted], lines.Select(l => l.Kind));
    }
}
