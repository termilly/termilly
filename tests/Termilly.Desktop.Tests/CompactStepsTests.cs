using System.Text;
using System.Text.Json;
using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>What's under a tool's line in the Chat view: what a command printed, what an edit changed, how long it took.</summary>
public class CompactStepsTests
{
    private static CompactLine Last(ICompactReader reader, params string[] lines)
    {
        var log = new CompactLog();
        foreach (var line in lines)
        {
            reader.Read(Encoding.UTF8.GetBytes(line), log);
        }
        return log.All()[^1];
    }

    private static string Call(string name, string input) =>
        $$$"""{"type":"assistant","uuid":"a","timestamp":"2026-12-09T10:00:00.000Z","message":{"content":[{"type":"tool_use","id":"t","name":"{{{name}}}","input":{{{input}}}}]}}""";

    private static string Result(string details, string content = "ok", bool error = false) =>
        $$$"""{"type":"user","uuid":"r","timestamp":"2026-12-09T10:00:02.400Z","message":{"content":[{"type":"tool_result","tool_use_id":"t","content":{{{JsonSerializer.Serialize(content)}}},"is_error":{{{(error ? "true" : "false")}}}}]},"toolUseResult":{{{details}}}}""";

    private static string Item(string item) => $$$"""{"type":"event_msg","payload":{"type":"item_completed","item":{{{item}}}}}""";

    [Fact]
    public void A_claude_command_has_what_it_printed_its_errors_after_and_how_long_it_took()
    {
        var step = Last(new CompactClaude(), Call("Bash", """{"command":"cd app\nnpm run build"}"""),
            Result("""{"stdout":"\u001b[32mbuilt\u001b[0m\n","stderr":"1 warning","interrupted":false}""")).Step!;

        Assert.Equal(new CompactStep(Output: "built\n1 warning", Command: "cd app\nnpm run build", Took: "2.4s"), step);
    }

    [Fact]
    public void A_claude_command_that_failed_has_its_output_without_the_exit_code_its_line_says()
    {
        var line = Last(new CompactClaude(), Call("Bash", """{"command":"make"}"""), Result("\"Error\"", "Exit code 2\nno rule", error: true));

        Assert.Equal(("Exit code 2", "no rule", true), (line.Detail, line.Step!.Output, line.Failed));
    }

    [Fact]
    public void A_claude_to_do_list_has_its_steps_and_which_are_done()
    {
        const string Todos = """{"todos":[{"content":"Find it\nin the menu","status":"completed"},{"content":"Fix it","status":"in_progress"}]}""";
        var running = Last(new CompactClaude(), Call("TodoWrite", Todos));
        var line = Last(new CompactClaude(), Call("TodoWrite", Todos), Result("{}"));

        Assert.Equal([new CompactPlanStep("Find it", Done: true), new CompactPlanStep("Fix it", Done: false)], line.Plan!);
        Assert.Equal(line.Plan!, running.Plan!);
        Assert.Equal((CompactVerbs.Plan, "1 of 2"), (line.Verb, line.Detail));
    }

    [Fact]
    public void A_claude_to_do_list_it_cleared_has_no_steps()
    {
        Assert.Empty(Last(new CompactClaude(), Call("TodoWrite", """{"todos":[]}"""), Result("{}")).Plan!);
    }

    [Fact]
    public void A_running_claude_command_says_since_when()
    {
        var line = Last(new CompactClaude(), Call("Bash", """{"command":"make"}"""));

        Assert.Equal((false, DateTimeOffset.Parse("2026-12-09T10:00:00Z", null).ToUnixTimeMilliseconds()), (line.Done, line.Step!.StartedAt));
    }

    [Fact]
    public void A_claude_edit_has_its_hunks_and_a_new_file_its_lines()
    {
        var edit = Last(new CompactClaude(), Call("Edit", """{"file_path":"a.ts"}"""), Result("""{"structuredPatch":[{"oldStart":87,"newStart":88,"lines":[" a","-b","+c"]}]}"""));
        var created = Last(new CompactClaude(), Call("Write", """{"file_path":"b.ts"}"""), Result("""{"type":"create","content":"one\ntwo\n"}"""));

        Assert.Equal("@@ -87 +88 @@\n a\n-b\n+c", edit.Step!.Diff);
        Assert.Equal("@@ -0 +1 @@\n+one\n+two", created.Step!.Diff);
    }

    [Fact]
    public void A_codex_command_and_edit_have_the_same()
    {
        var command = Last(new CompactCodex(), Item("""{"type":"CommandExecution","id":"c","parsed_cmd":[{"type":"unknown","cmd":"make"}],"aggregated_output":"ok\r\n","exit_code":0,"duration":{"secs":1,"nanos":250000000}}"""));
        var edit = Last(new CompactCodex(), Item("""{"type":"FileChange","id":"f","changes":{"a.cs":{"type":"update","unified_diff":"--- a\n+++ b\n@@ -1,2 +1,2 @@\n-x\n+y\n"}},"status":"completed"}"""));

        Assert.Equal(new CompactStep(Output: "ok", Took: CompactSteps.Took(1250)), command.Step);
        Assert.Equal("@@ -1,2 +1,2 @@\n-x\n+y", edit.Step!.Diff);
    }

    [Fact]
    public void What_a_read_found_stays_out()
    {
        Assert.Null(Last(new CompactCodex(), Item("""{"type":"CommandExecution","id":"c","parsed_cmd":[{"type":"read","cmd":"cat a","path":"a"}],"aggregated_output":"secret","exit_code":0}""")).Step);
    }

    [Fact]
    public void A_long_output_is_its_end_and_a_line_drawn_over_itself_reads_as_it_ended()
    {
        var lines = string.Join('\n', Enumerable.Range(1, CompactSteps.MaxOutputLines + 50));

        var step = CompactSteps.Command("x", "x", lines + "\n10%\r100%\n", null);
        var huge = CompactSteps.Command("x", "x", new string('a', 1_000_000), null);

        Assert.Equal(CompactSteps.MaxOutputLines, step.Output!.Split('\n').Length);
        Assert.EndsWith("\n200\n100%", step.Output, StringComparison.Ordinal);
        Assert.True(step.Short);
        Assert.True(huge is { Short: true, Output.Length: < 10_000 });
    }

    [Fact]
    public void A_long_edit_is_its_start()
    {
        Assert.Equal("@@ -0 +1 @@\n+one\n+", CompactSteps.Edit(CompactSteps.Added("one\r\n\r\n"))!.Diff);
        var step = CompactSteps.Edit(CompactSteps.Added(string.Join('\n', Enumerable.Range(1, 1000))))!;

        Assert.Equal((CompactSteps.MaxDiffLines, true), (step.Diff!.Split('\n').Length, step.Short));
    }

    [Theory]
    [InlineData(199, "0.2s")]
    [InlineData(8100, "8.1s")]
    [InlineData(41_000, "41s")]
    [InlineData(134_000, "2m 14s")]
    public void A_step_says_how_long_it_took(int ms, string took) => Assert.Equal(took, CompactSteps.Took(ms));

    [Theory]
    [InlineData("original", "original")]
    [InlineData("theme", "theme")]
    [InlineData("unknown", "original")]
    public void Chat_styles_and_colors_survive_settings_updates(string colors, string expected)
    {
        foreach (var style in SettingValues.AgentStyle.All)
        {
            var saved = JsonSerializer.SerializeToElement(new { viewStyle = style, chatColors = colors });
            var agents = new AppSettings().WithGroup("agents", saved).Agents;
            Assert.Equal((style, expected), (agents.ViewStyle, agents.ChatColors));
        }
    }

    [Theory]
    [InlineData("""{ "openIn": "full", "viewStyle": "chapters" }""", "full", "chapters")]
    [InlineData("""{ "openIn": "huge", "viewStyle": "neon" }""", "detailed", "margin")]
    [InlineData("{}", "detailed", "margin")]
    public void New_agents_open_in_Detailed_and_Margin_unless_others_are_picked(string saved, string view, string style)
    {
        var agents = new AppSettings().WithGroup("agents", JsonElement.Parse(saved)).Agents;

        Assert.Equal((view, style), (agents.OpenIn, agents.ViewStyle));
    }
}
