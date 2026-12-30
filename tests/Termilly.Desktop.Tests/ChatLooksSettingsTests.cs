namespace Termilly.Desktop.Tests;

/// <summary>How the Chat view groups its steps, and what stands beside a chat in Focus: each choice is kept, and anything else is the default.</summary>
public sealed class ChatLooksSettingsTests
{
    [Fact]
    public void Every_choice_is_kept()
    {
        Assert.All(SettingValues.StepGroups.All, groups =>
            Assert.Equal(groups, new AgentSettings { StepGroups = groups }.Normalize().StepGroups));
        Assert.All(SettingValues.CodeStep.All, step =>
            Assert.Equal(step, new AgentSettings { CodeStart = step }.Normalize().CodeStart));
        Assert.All(SettingValues.CodeBar.All, bar =>
            Assert.Equal(bar, new AgentSettings { CodeBar = bar }.Normalize().CodeBar));
        Assert.All(SettingValues.FocusChatSides.All, sides =>
            Assert.Equal(sides, new InterfaceSettings { FocusChatSides = sides }.Normalize().FocusChatSides));
        Assert.All(SettingValues.PinnedPrompts.All, look =>
            Assert.Equal(look, new InterfaceSettings { PinnedPrompts = look }.Normalize().PinnedPrompts));
    }

    [Theory]
    [InlineData("sideways")]
    [InlineData("")]
    [InlineData(null)]
    public void Anything_else_is_the_default(string? value)
    {
        Assert.Equal(SettingValues.StepGroups.Between, new AgentSettings { StepGroups = value! }.Normalize().StepGroups);
        Assert.Equal(SettingValues.CodeStep.Card, new AgentSettings { CodeStart = value! }.Normalize().CodeStart);
        Assert.Equal(SettingValues.CodeBar.Wide, new AgentSettings { CodeBar = value! }.Normalize().CodeBar);
        Assert.Equal(SettingValues.FocusChatSides.Contents, new InterfaceSettings { FocusChatSides = value! }.Normalize().FocusChatSides);
        Assert.Equal(SettingValues.PinnedPrompts.Card, new InterfaceSettings { PinnedPrompts = value! }.Normalize().PinnedPrompts);
    }
}
