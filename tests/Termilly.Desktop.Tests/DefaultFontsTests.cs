using System.IO;

namespace Termilly.Desktop.Tests;

/// <summary>
/// The fonts a new installation starts with (Geist for the app, Consolas at 12px for terminals; a Mac as before), while
/// one that saved its settings keeps the fonts it has: settings.json holds every value, the app font's "system default"
/// (null) too.
/// </summary>
public sealed class DefaultFontsTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-tests", Guid.NewGuid().ToString("N"));

    public DefaultFontsTests() => Directory.CreateDirectory(_dir);

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    [Fact]
    public void A_new_installation_starts_with_Geist_and_Consolas_at_12px()
    {
        var settings = SettingsFile.Load(Path.Combine(_dir, "settings.json"));
        Assert.Equal(("Geist", "Consolas", 12.0), (settings.Interface.Font, settings.Terminal.FontFamily, settings.Terminal.FontSize));
    }

    [Fact]
    public void A_new_Mac_installation_starts_as_before_the_new_defaults()
    {
        // The system's font for the app; Consolas (missing there, so the page's fallback) at 14px for terminals.
        var settings = SettingsFile.DefaultsFor(mac: true);
        Assert.Equal((null, "Consolas", 14.0), (settings.Interface.Font, settings.Terminal.FontFamily, settings.Terminal.FontSize));
        Assert.Equal(("Geist", 12.0), (SettingsFile.DefaultsFor(mac: false).Interface.Font, SettingsFile.DefaultsFor(mac: false).Terminal.FontSize));
    }

    [Fact]
    public void Saved_settings_keep_their_fonts()
    {
        var path = Path.Combine(_dir, "settings.json");
        SettingsFile.Save(new AppSettings
        {
            Interface = new() { Font = null },
            Terminal = new() { FontFamily = "Consolas", FontSize = 14 },
        }, path);
        var settings = SettingsFile.Load(path);
        Assert.Equal((null, "Consolas", 14.0), (settings.Interface.Font, settings.Terminal.FontFamily, settings.Terminal.FontSize));
    }

    [Fact]
    public void In_a_file_from_before_the_agents_font_agents_follow_the_terminals_until_a_font_is_picked()
    {
        var path = Path.Combine(_dir, "settings.json");
        File.WriteAllText(path, """{ "version": 2, "interface": { "layout": "normal" } }""");
        var agents = SettingsFile.Load(path).Agents;
        Assert.Equal((null, null), (agents.Font, agents.FontSize));
    }

    [Theory]
    [InlineData(" Geist ", 15.4, "Geist", 15.0)]
    [InlineData(" ", 100.0, null, TerminalSettings.MaxFontSize)]
    [InlineData(null, 1.0, null, TerminalSettings.MinFontSize)]
    [InlineData(null, null, null, null)]
    public void The_agents_font_is_checked_and_kept(string? font, double? size, string? keptFont, double? keptSize)
    {
        var path = Path.Combine(_dir, "settings.json");
        SettingsFile.Save(new AppSettings { Agents = new AgentSettings { Font = font, FontSize = size }.Normalize() }, path);
        var agents = SettingsFile.Load(path).Agents;
        Assert.Equal((keptFont, keptSize), (agents.Font, agents.FontSize));
    }
}
