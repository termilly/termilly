using System.IO;

namespace Termilly.Desktop.Tests;

/// <summary>
/// The fonts a new installation starts with (Geist for the app, Consolas at 13px for terminals; a Mac as before), while
/// one that saved its settings keeps the fonts it has: settings.json holds every value, the app font's "system default"
/// (null) too.
/// </summary>
public sealed class DefaultFontsTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-tests", Guid.NewGuid().ToString("N"));

    public DefaultFontsTests() => Directory.CreateDirectory(_dir);

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    [Fact]
    public void A_new_installation_starts_with_Geist_and_Consolas_at_13px()
    {
        var settings = SettingsFile.Load(Path.Combine(_dir, "settings.json"));
        Assert.Equal(("Geist", "Consolas", 13.0), (settings.Interface.Font, settings.Terminal.FontFamily, settings.Terminal.FontSize));
    }

    [Fact]
    public void A_new_Mac_installation_starts_as_before_the_new_defaults()
    {
        // The system's font for the app; Consolas (missing there, so the page's fallback) at 14px for terminals.
        var settings = SettingsFile.DefaultsFor(mac: true);
        Assert.Equal((null, "Consolas", 14.0), (settings.Interface.Font, settings.Terminal.FontFamily, settings.Terminal.FontSize));
        Assert.Equal(("Geist", 13.0), (SettingsFile.DefaultsFor(mac: false).Interface.Font, SettingsFile.DefaultsFor(mac: false).Terminal.FontSize));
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
}
