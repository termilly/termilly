namespace Termilly.Desktop.Tests;

/// <summary>
/// Where Minimal keeps the title bar's buttons: anyone on Minimal before there was a choice keeps the dock, anyone else
/// starts with the strip, and a choice made is kept.
/// </summary>
public sealed class MinimalButtonsTests
{
    [Theory]
    [InlineData(SettingValues.Layout.Minimal, SettingValues.MinimalButtons.Dock)]
    [InlineData(SettingValues.Layout.Normal, SettingValues.MinimalButtons.Strip)]
    public void Settings_from_before_the_choice_follow_the_layout(string layout, string buttons) =>
        Assert.Equal(buttons, new InterfaceSettings { Layout = layout }.Normalize().MinimalButtons);

    [Theory]
    [InlineData(SettingValues.MinimalButtons.Strip)]
    [InlineData(SettingValues.MinimalButtons.Dock)]
    public void A_choice_made_is_kept(string buttons) =>
        Assert.Equal(buttons, new InterfaceSettings { Layout = SettingValues.Layout.Minimal, MinimalButtons = buttons }.Normalize().MinimalButtons);

    [Fact]
    public void An_unknown_value_follows_the_layout() =>
        Assert.Equal(SettingValues.MinimalButtons.Dock, new InterfaceSettings { Layout = SettingValues.Layout.Minimal, MinimalButtons = "floating" }.Normalize().MinimalButtons);

    [Fact]
    public void The_quick_bar_shows_in_minimal_to_start_with() => Assert.True(new InterfaceSettings().MinimalQuickBar);
}
