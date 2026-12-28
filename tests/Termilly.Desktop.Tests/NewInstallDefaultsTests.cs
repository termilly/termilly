using System.IO;

namespace Termilly.Desktop.Tests;

/// <summary>
/// What a new installation starts with (NewInstallDefaults), and what it leaves off: anything that opens the PC to
/// others or belongs to one person. A settings file keeps its values, one from before a setting existed too.
/// </summary>
public sealed class NewInstallDefaultsTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-tests", Guid.NewGuid().ToString("N"));

    public NewInstallDefaultsTests() => Directory.CreateDirectory(_dir);

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private string SettingsPath => Path.Combine(_dir, "settings.json");

    [Fact]
    public void Terminals_start_at_12px_with_ClearType_and_the_five_hour_limit()
    {
        var terminal = SettingsFile.Load(SettingsPath).Terminal;
        Assert.Equal((12.0, SettingValues.TextSmoothing.ClearType, true), (terminal.FontSize, terminal.TextSmoothing, terminal.StatusFiveHour));
    }

    [Fact]
    public void The_window_starts_in_Light_as_setup_does_with_joined_panels_and_Minimal_in_a_dock()
    {
        var look = SettingsFile.Load(SettingsPath).Interface;
        Assert.Equal("light", NewInstallDefaults.WindowsTheme);
        Assert.Equal(
            (NewInstallDefaults.WindowsTheme, SettingValues.PaneNames.Line, SettingValues.TabMark.Joined, false, SettingValues.MinimizeTo.Tray),
            (look.Theme, look.PaneNames, look.TabMark, look.PanelGaps, look.MinimizeTo));
        Assert.Equal((SettingValues.MinimalButtons.Dock, SettingValues.WorkspaceMark.Name), (look.MinimalButtons, look.WorkspaceMark));
    }

    [Fact]
    public void The_sidebar_starts_with_the_pen_for_unsent_prompts_and_a_windows_workspace_on_its_line()
    {
        var look = SettingsFile.Load(SettingsPath).Interface;
        Assert.Equal((true, true), (look.DraftMark, look.WindowPlaceInline));
    }

    [Fact]
    public void A_background_starts_behind_the_window_dimmed_and_blurred()
    {
        var background = SettingsFile.Load(SettingsPath).Background;
        Assert.Equal(
            (BackgroundValues.GradientColor.Surface, BackgroundValues.GradientColor.Text, 54, 5, BackgroundValues.Behind.Window),
            (background.GradientGlow, background.GradientSecondGlow, background.Dim, background.Blur, background.Behind));
    }

    [Fact]
    public void News_opens_the_notification_center_and_done_and_quit_have_a_sound()
    {
        var news = SettingsFile.Load(SettingsPath).Notifications;
        Assert.Equal(
            (true, SettingValues.Sound.Ping5, SettingValues.Sound.Ping2, 70),
            (news.OpenCenter, news.SoundDone, news.SoundQuit, news.SoundVolume));
    }

    [Fact]
    public void Agents_open_in_Custom_in_JetBrains_Mono_NL_showing_only_what_is_said()
    {
        var agents = SettingsFile.Load(SettingsPath).Agents;
        Assert.Equal((SettingValues.AgentView.Custom, ViewPicks.WithoutSteps), (agents.OpenIn, agents.CustomView.All));
        Assert.Equal((NewInstallDefaults.AgentFont, null), (agents.Font, agents.FontSize));
        Assert.Equal(
            (SettingValues.AgentLine.Off, SettingValues.CostDisplay.Off, SettingValues.AfterMerge.Keep, SettingValues.AskView.Command, 12),
            (agents.Line, agents.CostDisplay, agents.AfterMerge, agents.AskView, agents.WorktreeLimit));
        Assert.True(SettingsFile.Load(SettingsPath).Changes.Wrap);
    }

    [Fact]
    public void Secrets_are_hidden_in_saved_output_and_clips_come_from_Termilly_alone()
    {
        var settings = SettingsFile.Load(SettingsPath);
        Assert.Equal(
            (true, false, SettingValues.PhoneAlerts.Away, SettingValues.PcSize.Fit),
            (settings.Session.RedactSecrets, settings.Clips.OtherApps, settings.Phone.Alerts, settings.Phone.PcSize));
    }

    [Fact]
    public void Nothing_that_opens_the_PC_to_others_or_is_one_persons_own_is_on()
    {
        var settings = SettingsFile.Load(SettingsPath);
        Assert.Equal(
            (false, false, false, false, false),
            (settings.Phone.Enabled, settings.Phone.AllowTyping, settings.Phone.AllowOpening, settings.Phone.AllowClosing, settings.Agents.ApiAllowInput));
        Assert.True(settings.Interface.Shortcuts is null or { Count: 0 });
        Assert.Empty(settings.Commands.Snippets ?? []);
        Assert.Empty(settings.Safety.PasteWarningOff ?? []);
    }

    [Fact]
    public void A_Mac_keeps_its_14px_terminals_and_takes_the_rest()
    {
        var mac = SettingsFile.DefaultsFor(mac: true);
        Assert.Equal((14.0, SettingValues.TextSmoothing.ClearType, false), (mac.Terminal.FontSize, mac.Terminal.TextSmoothing, mac.Interface.PanelGaps));
    }

    [Fact]
    public void A_file_from_before_these_settings_keeps_what_it_had()
    {
        File.WriteAllText(SettingsPath, """{ "version": 2, "interface": { "layout": "normal" } }""");
        var older = SettingsFile.Load(SettingsPath);
        Assert.Equal(
            (13.0, SettingValues.TextSmoothing.Grayscale, true, SettingValues.AgentLine.On, false),
            (older.Terminal.FontSize, older.Terminal.TextSmoothing, older.Interface.PanelGaps, older.Agents.Line, older.Notifications.OpenCenter));
    }

    [Fact]
    public void Animations_start_on_in_a_new_installation()
    {
        var look = SettingsFile.Load(SettingsPath).Interface;
        Assert.Equal((true, true), (look.LayoutAnimation, look.WorkspaceAnimation));
    }

    /// <summary>1.11.0 saved workspaceAnimation but had no layoutAnimation; an older file has neither.</summary>
    [Theory]
    [InlineData("""{ }""", true, true)]
    [InlineData("""{ "workspaceAnimation": false }""", true, false)]
    [InlineData("""{ "workspaceAnimation": true, "layoutAnimation": false }""", false, true)]
    [InlineData("""{ "workspaceAnimation": false, "layoutAnimation": false }""", false, false)]
    public void An_upgrade_turns_animations_on_unless_the_file_says_otherwise(string saved, bool layout, bool workspace)
    {
        File.WriteAllText(SettingsPath, $$"""{ "version": 2, "interface": {{saved}} }""");
        var look = SettingsFile.Load(SettingsPath).Interface;
        Assert.Equal((layout, workspace), (look.LayoutAnimation, look.WorkspaceAnimation));
    }
}
