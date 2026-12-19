extern alias agent;

using System.Globalization;
using System.Text;
using agent::Termilly.Agent;
using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>A long brief never goes on a member's command line: npm's codex.cmd runs through cmd, which takes 8,191 characters.</summary>
public sealed partial class TeamEngineTests
{
    /// <summary>What cmd takes as one command line.</summary>
    private const int CmdLimit = 8191;
    private const string LastLine = "the very last line of the summary";

    /// <summary>A Reviewer started on a task whose builder said this much.</summary>
    private TeamRun Reviewed(string summary)
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, "3f9c2d1", summary, "");
        _engine.MemberOpened(run.Id, "reviewer", "p-rev");
        return run;
    }

    private static string Long(int lines)
    {
        var b = new StringBuilder();
        for (var i = 0; i < lines; i++)
        {
            b.AppendLine(CultureInfo.InvariantCulture, $"[ ] Step {i}: something the page must do, said at some length");
        }
        return b.Append(LastLine).ToString();
    }

    [Fact]
    public void A_long_brief_is_read_with_a_tool_and_fits_cmd_with_Codexs_hooks()
    {
        Reviewed(Long(250));
        var launch = _terms.Opened[^1];

        var hooks = new CodexStarter(new FakeCodexInstall(null)).Arguments(new AgentLaunch("", "", @"C:\Users\someone\AppData\Local\Programs\Termilly\agent\termilly.exe", Windows: true)).Sum(a => a.Length + 3);
        Assert.True(TeamEngine.MaxTypedBrief + hooks < CmdLimit - 1000, $"{TeamEngine.MaxTypedBrief} + {hooks}");
        Assert.True(launch.Prompt.Length <= TeamEngine.MaxTypedBrief);
        Assert.Contains("You are the Reviewer", launch.Prompt, StringComparison.Ordinal);
        Assert.Contains("#1", launch.Prompt, StringComparison.Ordinal);
        Assert.Contains("read_brief", launch.Prompt, StringComparison.Ordinal);

        var brief = _engine.Brief("p-rev", 1);
        Assert.Contains("at commit 3f9c2d1", brief, StringComparison.Ordinal);
        Assert.Contains(LastLine, brief, StringComparison.Ordinal);
        Assert.Contains("review_task", brief, StringComparison.Ordinal);
    }

    [Fact]
    public void A_very_long_brief_comes_in_parts_with_nothing_lost()
    {
        Reviewed(Long(900));
        var parts = new List<string>();
        do
        {
            parts.Add(_engine.Brief("p-rev", parts.Count + 1));
        }
        while (parts[^1].Contains($"call read_brief with part {parts.Count + 1}", StringComparison.Ordinal));

        Assert.True(parts.Count > 1);
        var whole = string.Join('\n', parts);
        Assert.All(Enumerable.Range(0, 900), i => Assert.Contains($"Step {i}: something the page must do, said at some length", whole, StringComparison.Ordinal));
        Assert.Contains("review_task", parts[^1], StringComparison.Ordinal);
        Assert.Throws<TeamRuleException>(() => _engine.Brief("p-rev", parts.Count + 1));
        Assert.Throws<TeamRuleException>(() => _engine.Brief("p-rev", 0));
    }

    [Fact]
    public void A_short_brief_is_typed_whole_as_before()
    {
        var run = Reviewed("writer and tests");
        Assert.Equal(TeamEngine.Plain(TeamBriefs.Reviewer(run, run.Tasks[0])), _terms.Opened[^1].Prompt);
        Assert.Equal(TeamBriefs.Reviewer(run, run.Tasks[0]), _engine.Brief("p-rev", 1));
    }

    [Fact]
    public void A_member_started_again_without_a_session_gets_its_long_brief_the_same_way()
    {
        Reviewed(Long(250));
        _engine.AfterRestart();
        _engine.MemberOpened(_runs.All()[0].Id, "reviewer", "p-rev2");

        Assert.True(_terms.Opened.Last(o => o.Member == "reviewer").Prompt.Length <= TeamEngine.MaxTypedBrief);
        var brief = _engine.Brief("p-rev2", 1);
        Assert.Contains(LastLine, brief, StringComparison.Ordinal);
        Assert.Contains("Termilly restarted", brief, StringComparison.Ordinal);
    }

    [Fact]
    public void A_resumed_member_can_still_read_its_whole_brief()
    {
        Reviewed(Long(250));
        _engine.AgentState("p-rev", "working", "s-rev", null);
        _engine.AfterRestart();
        _engine.MemberOpened(_runs.All()[0].Id, "reviewer", "p-rev2");

        var launch = _terms.Opened.Last(o => o.Member == "reviewer");
        Assert.Equal("s-rev", launch.Resume);
        Assert.StartsWith("Termilly restarted", launch.Prompt, StringComparison.Ordinal);
        Assert.Contains(LastLine, _engine.Brief("p-rev2", 1), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("")]
    [InlineData("x")]
    public void An_emoji_at_a_parts_end_stays_whole(string before)
    {
        var run = Reviewed("ok");
        run.Members.Single(m => m.Id == "reviewer").Brief = before + string.Concat(Enumerable.Repeat("😀", 15_000));
        Assert.Contains("😀\n\n(Part 1 of 2", _engine.Brief("p-rev", 1), StringComparison.Ordinal);
        Assert.StartsWith("😀", _engine.Brief("p-rev", 2), StringComparison.Ordinal);
    }

    [Fact]
    public void A_members_brief_is_not_saved_or_sent_to_the_page()
    {
        var run = Reviewed(Long(250));
        Assert.DoesNotContain("You are the Reviewer", System.Text.Json.JsonSerializer.Serialize(run, TeamJson.Options), StringComparison.Ordinal);
    }
}
