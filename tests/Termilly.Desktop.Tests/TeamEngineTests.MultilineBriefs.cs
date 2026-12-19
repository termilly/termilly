using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>A command line is one line, so a brief with your text of several lines is read with read_brief instead.</summary>
public sealed partial class TeamEngineTests
{
    private const string TwoRules = "Plain English.\nShort sentences.";
    private const string TwoSteps = "Test first.\nThen fix.";

    [Theory]
    [InlineData(TwoRules, null)]
    [InlineData("", TwoSteps)]
    [InlineData(TwoRules, TwoSteps)]
    [InlineData("", "Test first.\rThen fix.")]
    public void Your_text_of_several_lines_reaches_the_member_whole(string rules, string? instructions)
    {
        _teams.Mine.Add(Edited(rules, instructions));
        Start(OwnId);

        Assert.Contains("call read_brief", _terms.Opened[^1].Prompt, StringComparison.Ordinal);
        _engine.MemberOpened(_runs.All()[0].Id, "orchestrator", "p-orch");
        var brief = _engine.Brief("p-orch", 1);
        Assert.Contains(rules, brief, StringComparison.Ordinal);
        Assert.Contains(instructions ?? "", brief, StringComparison.Ordinal);
    }

    [Fact]
    public void Your_text_of_one_line_is_still_typed()
    {
        _teams.Mine.Add(Edited("Plain English.\n", Mine));
        Start(OwnId);

        Assert.Contains(Mine, _terms.Opened[^1].Prompt, StringComparison.Ordinal);
    }
}
