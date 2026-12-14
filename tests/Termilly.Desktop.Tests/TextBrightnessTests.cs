namespace Termilly.Desktop.Tests;

/// <summary>Each font's brightness (Settings › Appearance › Text) is kept within the steps Settings offers.</summary>
public class TextBrightnessTests
{
    [Fact]
    public void EachFontStartsAtTheThemesOwn()
    {
        Assert.Equal(SettingValues.TextBrightness.Default, new TerminalSettings().Normalize().TextBrightness);
        Assert.Equal(SettingValues.TextBrightness.Default, new AgentSettings().Normalize().TextBrightness);
        Assert.Equal(SettingValues.TextBrightness.Default, new InterfaceSettings().Normalize().TextBrightness);
    }

    [Fact]
    public void AStepPastTheEndsIsTheEnd()
    {
        Assert.Equal(SettingValues.TextBrightness.Max, new TerminalSettings { TextBrightness = 9 }.Normalize().TextBrightness);
        Assert.Equal(SettingValues.TextBrightness.Min, new AgentSettings { TextBrightness = -9 }.Normalize().TextBrightness);
        Assert.Equal(2, new InterfaceSettings { TextBrightness = 2 }.Normalize().TextBrightness);
    }
}
