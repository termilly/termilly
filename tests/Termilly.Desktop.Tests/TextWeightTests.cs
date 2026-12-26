namespace Termilly.Desktop.Tests;

/// <summary>Each font's weight (Settings › Appearance › Text) is kept within the levels Settings offers.</summary>
public class TextWeightTests
{
    [Fact]
    public void EachFontStartsAtNormal()
    {
        Assert.Equal(SettingValues.TextWeight.Default, new TerminalSettings().Normalize().TextWeight);
        Assert.Equal(SettingValues.TextWeight.Default, new AgentSettings().Normalize().TextWeight);
        Assert.Equal(SettingValues.TextWeight.Default, new InterfaceSettings().Normalize().TextWeight);
    }

    [Fact]
    public void ALevelPastTheEndsIsTheEnd()
    {
        Assert.Equal(SettingValues.TextWeight.Max, new TerminalSettings { TextWeight = 9 }.Normalize().TextWeight);
        Assert.Equal(SettingValues.TextWeight.Min, new AgentSettings { TextWeight = -9 }.Normalize().TextWeight);
        Assert.Equal(2, new InterfaceSettings { TextWeight = 2 }.Normalize().TextWeight);
    }
}
