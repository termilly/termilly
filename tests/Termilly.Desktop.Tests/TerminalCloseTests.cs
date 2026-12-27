namespace Termilly.Desktop.Tests;

/// <summary>How a closed terminal goes: a way picked is kept, an unknown one is gone at once, as before the setting.</summary>
public sealed class TerminalCloseTests
{
    [Fact]
    public void Every_way_is_kept() =>
        Assert.All(SettingValues.TerminalClose.All, way =>
            Assert.Equal(way, new InterfaceSettings { TerminalClose = way }.Normalize().TerminalClose));

    [Theory]
    [InlineData("explode")]
    [InlineData("")]
    public void An_unknown_way_is_gone_at_once(string way) =>
        Assert.Equal(SettingValues.TerminalClose.None, new InterfaceSettings { TerminalClose = way }.Normalize().TerminalClose);

    [Fact]
    public void Nothing_plays_until_the_user_picks_one() =>
        Assert.Equal(SettingValues.TerminalClose.None, new InterfaceSettings().TerminalClose);
}
