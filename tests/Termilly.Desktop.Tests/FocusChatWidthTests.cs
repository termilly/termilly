namespace Termilly.Desktop.Tests;

/// <summary>How wide a chat is in Focus: a width picked is kept, an unknown one is Normal.</summary>
public sealed class FocusChatWidthTests
{
    [Fact]
    public void Every_width_is_kept() =>
        Assert.All(SettingValues.FocusChatWidth.All, width =>
            Assert.Equal(width, new InterfaceSettings { FocusChatWidth = width }.Normalize().FocusChatWidth));

    [Theory]
    [InlineData("huge")]
    [InlineData("")]
    public void An_unknown_width_is_normal(string width) =>
        Assert.Equal(SettingValues.FocusChatWidth.Normal, new InterfaceSettings { FocusChatWidth = width }.Normalize().FocusChatWidth);
}
