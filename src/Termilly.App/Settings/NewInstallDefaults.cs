namespace Termilly.Desktop;

/// <summary>
/// What a new installation starts with, where that differs from the groups' own defaults. Set here rather than in the
/// groups: a file saved before a setting existed has no value for it, and keeps what it had then (the group's default).
/// Left at the groups' defaults on purpose: anything that opens the PC to others (the phone app and what it may do,
/// agents typing into terminals) and anything that is one person's own (snippets, shortcuts).
/// </summary>
internal static class NewInstallDefaults
{
    /// <summary>js/themes.js's Light, what a new installation on Windows starts in: the look setup has.</summary>
    internal const string WindowsTheme = "light";
    /// <summary>The font of the agents' Chat: a family Termilly brings (the repository's fonts folder of this name).</summary>
    internal const string AgentFont = "JetBrains Mono NL";
    private const int BackgroundDim = 54;
    private const int BackgroundBlur = 5;
    private const int SoundVolume = 70;
    private const int WorktreeLimit = 12;

    /// <summary>
    /// The defaults on a system. A Mac keeps the fonts it had before Geist became the default: the system's own for the
    /// app, and 14px terminals. Linux and macOS keep following the system's light or dark mode.
    /// </summary>
    public static AppSettings For(bool mac)
    {
        var plain = new AppSettings().Normalize();
        var defaults = plain with
        {
            Terminal = Terminal(plain.Terminal),
            Interface = Interface(plain.Interface),
            Background = Background(plain.Background),
            Notifications = Notifications(plain.Notifications),
            Session = plain.Session with { RedactSecrets = true },
            Agents = Agents(plain.Agents),
            Phone = plain.Phone with { Alerts = SettingValues.PhoneAlerts.Away, PcSize = SettingValues.PcSize.Fit },
            Clips = plain.Clips with { OtherApps = false },
            Changes = plain.Changes with { Wrap = true },
        };
        return mac
            ? defaults with
            {
                Interface = defaults.Interface with { Font = null },
                Terminal = defaults.Terminal with { FontSize = TerminalSettings.MacDefaultFontSize },
            }
            : defaults;
    }

    private static TerminalSettings Terminal(TerminalSettings plain) => plain with
    {
        FontSize = TerminalSettings.NewInstallFontSize,
        TextSmoothing = SettingValues.TextSmoothing.ClearType,
    };

    /// <summary>
    /// Workspaces start without colour dots and tree lines, with the full row highlighted and the open one's name in the
    /// accent colour; panels joined; Minimal's buttons in a floating dock; a window's workspace on its line, and the pen for unsent prompts.
    /// </summary>
    private static InterfaceSettings Interface(InterfaceSettings plain) => plain with
    {
        Theme = OperatingSystem.IsWindows() ? WindowsTheme : plain.Theme,
        TabMark = SettingValues.TabMark.Joined,
        PanelGaps = false,
        MinimizeTo = SettingValues.MinimizeTo.Tray,
        WorkspaceDots = false,
        TreeLines = false,
        SidebarMark = SettingValues.SidebarMark.Row,
        WorkspaceMark = SettingValues.WorkspaceMark.Name,
        MinimalButtons = SettingValues.MinimalButtons.Dock,
        WindowPlaceInline = true,
        DraftMark = true,
    };

    private static BackgroundSettings Background(BackgroundSettings plain) => plain with
    {
        GradientGlow = BackgroundValues.GradientColor.Surface,
        GradientSecondGlow = BackgroundValues.GradientColor.Text,
        Dim = BackgroundDim,
        Blur = BackgroundBlur,
        Behind = BackgroundValues.Behind.Window,
    };

    private static NotificationSettings Notifications(NotificationSettings plain) => plain with
    {
        OpenCenter = true,
        SoundDone = SettingValues.Sound.Ping5,
        SoundQuit = SettingValues.Sound.Ping2,
        SoundVolume = SoundVolume,
    };

    /// <summary>Agents open in Custom showing what is said, without the steps; small terminals; up to 12 worktrees.</summary>
    private static AgentSettings Agents(AgentSettings plain) => plain with
    {
        OpenIn = SettingValues.AgentView.Custom,
        CustomView = plain.CustomView with { All = ViewPicks.WithoutSteps },
        ViewStyle = SettingValues.AgentStyle.Terminals,
        Line = SettingValues.AgentLine.Off,
        CostDisplay = SettingValues.CostDisplay.Off,
        WorktreeLimit = WorktreeLimit,
        Font = AgentFont,
    };
}
