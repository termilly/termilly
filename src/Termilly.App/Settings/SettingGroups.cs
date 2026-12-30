namespace Termilly.Desktop;

// The groups of AppSettings, each with its defaults and its own check of what it was given (Normalize). A value
// that isn't one of a setting's own (SettingValues) becomes its default; lists are cleaned and capped.

/// <summary>How terminals look and behave: font, cursor, scrollback, images, the clipboard, colours, ports.</summary>
internal sealed record TerminalSettings
{
    public const string DefaultFont = "Consolas";
    public const double DefaultFontSize = 13;
    /// <summary>What a new installation starts at, and Ctrl+0 goes back to (NewInstallDefaults; js/constants.js).</summary>
    public const double NewInstallFontSize = 12;
    /// <summary>A Mac's terminals start as they did before 13px became the default (SettingsFile.DefaultsFor).</summary>
    public const double MacDefaultFontSize = 14;
    public const double MinFontSize = 8;
    public const double MaxFontSize = 32;
    public const double DefaultLineHeight = 1.2;
    private const double MinLineHeight = 1.0;
    private const double MaxLineHeight = 2.0;
    private const int LineHeightDigits = 1;
    public const int DefaultScrollback = 10_000;
    private const int MinScrollback = 1_000;
    public const int MaxScrollback = 50_000;

    public string FontFamily { get; init; } = DefaultFont;
    public double FontSize { get; init; } = DefaultFontSize;
    public string CursorStyle { get; init; } = SettingValues.CursorStyle.Default;
    public bool CursorBlink { get; init; } = true;
    public double LineHeight { get; init; } = DefaultLineHeight;
    public int Scrollback { get; init; } = DefaultScrollback;
    public string TextSmoothing { get; init; } = SettingValues.TextSmoothing.Default;
    /// <summary>How bright its text is: steps dimmer or brighter than the theme's own colour, 0 for that colour.</summary>
    public double TextBrightness { get; init; } = SettingValues.TextBrightness.Default;
    /// <summary>How heavy its text is: font weights lighter or bolder than normal, 0 for normal.</summary>
    public int TextWeight { get; init; } = SettingValues.TextWeight.Default;
    /// <summary>Terminals drawn on the GPU (xterm's WebGL add-on, js/gpu.js): smoother scrolling; text is greyscale-smoothed then.</summary>
    public bool GpuRendering { get; init; } = true;
    /// <summary>
    /// No graphics card for the window or its terminals (Windows: WebView2's --disable-gpu, Linux: WebKit's compositing
    /// off; macOS can only draw terminals on the CPU): least memory and no VRAM, more CPU for fast output. Applies at the
    /// next start.
    /// </summary>
    public bool LowMemory { get; init; }
    /// <summary>Images programs print (sixel, iTerm2's), shown inline.</summary>
    public bool InlineImages { get; init; } = true;
    /// <summary>Programs may set the clipboard (OSC 52).</summary>
    public bool ProgramClipboard { get; init; } = true;
    /// <summary>Selecting text in a terminal copies it.</summary>
    public bool CopyOnSelect { get; init; }
    /// <summary>At a shell prompt, the rest of a command from history in grey after the cursor (js/autocomplete.js).</summary>
    public bool Autocomplete { get; init; } = true;
    /// <summary>The autocomplete list also offers words on the screen.</summary>
    public bool AutocompleteScreenWords { get; init; } = true;
    /// <summary>New terminals show the time each line arrived, left of the output (js/lineinfo.js); each terminal can turn it on or off for itself.</summary>
    public bool LineTimes { get; init; }
    /// <summary>New terminals show each line's number, left of the output (js/lineinfo.js); each terminal can turn it on or off for itself.</summary>
    public bool LineNumbers { get; init; }
    /// <summary>What opens a web address in a terminal’s output (js/weblinks.js): Ctrl+click, or a plain click.</summary>
    public string LinkClick { get; init; } = SettingValues.LinkClick.Default;
    /// <summary>Where a new terminal opens (js/panes.js): beside the terminal in use, or as a tab with it.</summary>
    public string NewTerminals { get; init; } = SettingValues.NewTerminals.Default;
    /// <summary>The terminal colour scheme's id (js/themes.js); null: the theme's own.</summary>
    public string? Colors { get; init; }
    /// <summary>A terminal's row shows the ports its programs listen on.</summary>
    public bool Ports { get; init; } = true;
    /// <summary>A bar under each terminal: its agent's session, files changed, the git branch (js/statusbar.js). The window's bar has its own switch.</summary>
    public bool StatusBar { get; init; } = true;
    /// <summary>The status bar shows how full the agent's context is.</summary>
    public bool StatusContext { get; init; } = true;
    /// <summary>The status bar shows the plan's 5-hour limit (Claude's and Codex's).</summary>
    public bool StatusFiveHour { get; init; } = true;
    /// <summary>The status bar shows the plan's weekly limit.</summary>
    public bool StatusWeek { get; init; } = true;
    /// <summary>The status bar draws the context and plan limits as meters; off, as numbers only.</summary>
    public bool StatusMeters { get; init; } = true;
    /// <summary>The status bar takes the colour of what the agent is doing (working, needs you, error).</summary>
    public bool StatusStateColor { get; init; }

    /// <summary>A text size as it's kept: whole pixels, within the range.</summary>
    public static double AllowedFontSize(double size) => Math.Clamp(Math.Round(size), MinFontSize, MaxFontSize);

    public TerminalSettings Normalize() => this with
    {
        FontFamily = string.IsNullOrWhiteSpace(FontFamily) ? DefaultFont : FontFamily.Trim(),
        FontSize = AllowedFontSize(FontSize),
        TextBrightness = SettingValues.TextBrightness.Allowed(TextBrightness),
        TextWeight = SettingValues.TextWeight.Allowed(TextWeight),
        CursorStyle = SettingChecks.OneOf(CursorStyle, SettingValues.CursorStyle.All, SettingValues.CursorStyle.Default),
        LineHeight = Math.Clamp(Math.Round(LineHeight, LineHeightDigits), MinLineHeight, MaxLineHeight),
        Scrollback = Math.Clamp(Scrollback, MinScrollback, MaxScrollback),
        TextSmoothing = SettingChecks.OneOf(TextSmoothing, SettingValues.TextSmoothing.All, SettingValues.TextSmoothing.Default),
        LinkClick = SettingChecks.OneOf(LinkClick, SettingValues.LinkClick.All, SettingValues.LinkClick.Default),
        NewTerminals = SettingChecks.OneOf(NewTerminals, SettingValues.NewTerminals.All, SettingValues.NewTerminals.Default),
        Colors = SettingChecks.Trimmed(Colors),
    };
}

/// <summary>The app around the terminals: theme, its own font, the sidebar's activity and git status, updates, plugins.</summary>
internal sealed record InterfaceSettings
{
    private const int MaxDisabledPlugins = 100;
    /// <summary>The most shortcuts with keys of their own, and the longest id or keys one may have.</summary>
    private const int MaxShortcuts = 100;
    private const int MaxShortcutText = 40;
    /// <summary>The longest theme id js/themes.js uses.</summary>
    private const int MaxThemeId = 40;
    /// <summary>
    /// The app font a new installation starts with: setup installs it where it's missing (fonts/README.md); without it
    /// the page falls back to the system's. Saved settings keep theirs, "system default" (null) too.
    /// </summary>
    public const string DefaultFont = "Geist";

    public string Theme { get; init; } = SettingValues.Theme.FirstStart;
    /// <summary>The theme "system" shows while the system is in dark mode.</summary>
    public string ThemeDark { get; init; } = SettingValues.Theme.Dark;
    /// <summary>The theme "system" shows while the system is in light mode.</summary>
    public string ThemeLight { get; init; } = SettingValues.Theme.Light;
    /// <summary>Colour schemes imported from other terminals, newest first.</summary>
    public IReadOnlyList<CustomTheme>? CustomThemes { get; init; }
    /// <summary>Normal or Minimal (<see cref="SettingValues.Layout"/>).</summary>
    public string Layout { get; init; } = SettingValues.Layout.Default;
    /// <summary>In Minimal, a terminal's name on a line over it or on a bar shown on hover (<see cref="SettingValues.PaneNames"/>).</summary>
    public string PaneNames { get; init; } = SettingValues.PaneNames.Default;
    /// <summary>
    /// In Minimal, the title bar's buttons in the strip or in a floating dock (<see cref="SettingValues.MinimalButtons"/>);
    /// null in settings saved before the choice, when it follows the layout then (<see cref="SettingValues.MinimalButtons.For"/>).
    /// </summary>
    public string? MinimalButtons { get; init; }
    /// <summary>In Minimal, the Quick bar's buttons in the strip, after the workspace's name.</summary>
    public bool MinimalQuickBar { get; init; } = true;
    /// <summary>How a tab group marks its shown tab (<see cref="SettingValues.TabMark"/>).</summary>
    public string TabMark { get; init; } = SettingValues.TabMark.Default;
    /// <summary>The Files panel's icons in colour or grey (<see cref="SettingValues.FileIcons"/>).</summary>
    public string FileIcons { get; init; } = SettingValues.FileIcons.Default;
    /// <summary>Space and rounded corners between the sidebar, terminals and docked panels (Normal layout); off, they meet on a line.</summary>
    public bool PanelGaps { get; init; } = true;
    /// <summary>What a page with no terminals on it has behind it (<see cref="SettingValues.PageColor"/>; Normal layout).</summary>
    public string PageColor { get; init; } = SettingValues.PageColor.Default;
    /// <summary>How every scrollbar looks (<see cref="SettingValues.Scrollbars"/>).</summary>
    public string Scrollbars { get; init; } = SettingValues.Scrollbars.Default;
    /// <summary>With gaps off, outline the focused pane on all four sides.</summary>
    public bool FullPaneOutline { get; init; }
    /// <summary>The bar along the window's bottom: the version, the plan's limits, the branch (js/windowbar.js). The terminals' bars have their own switch.</summary>
    public bool WindowStatusBar { get; init; } = true;
    /// <summary>The title bar shows only while the mouse is at the window's top edge (Normal layout; js/titlebarhover.js).</summary>
    public bool HideTitleBar { get; init; }
    /// <summary>How it shows then (<see cref="SettingValues.ToolbarStyle"/>).</summary>
    public string ToolbarStyle { get; init; } = SettingValues.ToolbarStyle.Default;
    /// <summary>What the logo opens it as, with <see cref="SettingValues.ToolbarStyle.Icon"/> (<see cref="SettingValues.ToolbarForm"/>).</summary>
    public string ToolbarForm { get; init; } = SettingValues.ToolbarForm.Default;
    /// <summary>The colours of that logo, in the sidebar only (<see cref="SettingValues.WorkspaceLogo"/>).</summary>
    public string WorkspaceLogo { get; init; } = SettingValues.WorkspaceLogo.Default;
    /// <summary>What search's results are listed under (<see cref="SettingValues.SearchGroups"/>).</summary>
    public string SearchGroups { get; init; } = SettingValues.SearchGroups.Default;
    /// <summary>How wide a chat is in Focus (<see cref="SettingValues.FocusChatWidth"/>).</summary>
    public string FocusChatWidth { get; init; } = SettingValues.FocusChatWidth.Default;
    /// <summary>What stands left and right of a chat in Focus (<see cref="SettingValues.FocusChatSides"/>).</summary>
    public string FocusChatSides { get; init; } = SettingValues.FocusChatSides.Default;
    /// <summary>How the prompts pinned beside a chat in Focus show (<see cref="SettingValues.PinnedPrompts"/>).</summary>
    public string PinnedPrompts { get; init; } = SettingValues.PinnedPrompts.Default;
    /// <summary>Each workspace's colour dot: in the sidebar (Normal) and on the dock's workspace button (Minimal).</summary>
    public bool WorkspaceDots { get; init; } = true;
    /// <summary>Workspaces' names in the sidebar are in their own colours.</summary>
    public bool WorkspaceNameColors { get; init; }
    /// <summary>The line down the sidebar that ties a workspace's terminals to it (Normal).</summary>
    public bool TreeLines { get; init; } = true;
    /// <summary>The sidebar shows one workspace at a time, with arrows to the next workspace and computer (js/sidebarslider.js).</summary>
    public bool WorkspaceSlider { get; init; }
    /// <summary>How many closed agents the sidebar lists (<see cref="SettingValues.RecentlyClosedRows"/>).</summary>
    public int RecentlyClosedRows { get; init; } = SettingValues.RecentlyClosedRows.Default;
    /// <summary>A workspace's own Git, To do and Notepad pages are listed under its terminals too, not only in the sidebar's Windows group (js/sidebarwindows.js).</summary>
    public bool WindowsUnderTerminals { get; init; } = true;
    /// <summary>In the sidebar's Windows group, the workspace something belongs to stands after its name; off, on a line under it.</summary>
    public bool WindowPlaceInline { get; init; }
    /// <summary>In Focus, a pen after a terminal's name while its Chat's prompt box has text not sent yet (js/draftmark.js).</summary>
    public bool DraftMark { get; init; }
    /// <summary>How the sidebar marks the terminal you're in (<see cref="SettingValues.SidebarMark"/>).</summary>
    public string SidebarMark { get; init; } = SettingValues.SidebarMark.Default;
    /// <summary>How the sidebar marks the open workspace (<see cref="SettingValues.WorkspaceMark"/>).</summary>
    public string WorkspaceMark { get; init; } = SettingValues.WorkspaceMark.Default;
    /// <summary>Where a branch's pull request shows in the sidebar (<see cref="SettingValues.SidebarPulls"/>).</summary>
    public string SidebarPulls { get; init; } = SettingValues.SidebarPulls.Default;
    /// <summary>Going to another workspace is animated (js/workspaceswitch.js); off, it's there at once.</summary>
    public bool WorkspaceAnimation { get; init; } = true;
    /// <summary>A terminal picked in the sidebar flashes its pane once (js/arrived.js).</summary>
    public bool SidebarFlash { get; init; }
    /// <summary>Terminals slide into their new size when one closes or opens, or a panel docks (js/layoutmotion.js); off, they're there at once.</summary>
    public bool LayoutAnimation { get; init; } = true;
    /// <summary>How a closed terminal goes, with <see cref="LayoutAnimation"/> on (<see cref="SettingValues.TerminalClose"/>).</summary>
    public string TerminalClose { get; init; } = SettingValues.TerminalClose.Default;
    /// <summary>How menus that pick one of several mark the chosen one (<see cref="SettingValues.MenuPick"/>).</summary>
    public string MenuPick { get; init; } = SettingValues.MenuPick.Default;
    /// <summary>The app's font; null: the system's.</summary>
    public string? Font { get; init; } = DefaultFont;
    public bool ShowActivity { get; init; } = true;
    public bool ConfirmCloseWorkspace { get; init; } = true;
    public bool GitStatus { get; init; } = true;
    public bool CheckForUpdates { get; init; } = true;
    /// <summary>
    /// A newer version is installed when Termilly starts, before anything else runs (StartupUpdateGate). Windows'
    /// per-user installs only for now; off unless the user turns it on.
    /// </summary>
    public bool InstallUpdatesOnStart { get; init; }
    public IReadOnlyList<string>? DisabledPlugins { get; init; }
    /// <summary>The window's Minimize: to the taskbar, or the tray (Windows).</summary>
    public string MinimizeTo { get; init; } = SettingValues.MinimizeTo.Default;
    /// <summary>The window's Close: quit, or keep running in the tray (Windows).</summary>
    public string CloseAction { get; init; } = SettingValues.CloseAction.Default;
    /// <summary>Quitting asks first while a command or an agent is still running (unless shells are kept running).</summary>
    public bool ConfirmQuit { get; init; } = true;
    /// <summary>
    /// Linux on Wayland: Termilly runs as an X11 app (XWayland), as VS Code does, so it may place its windows (a
    /// terminal dragged out opens where it's let go). From the next start.
    /// </summary>
    public bool RunAsX11 { get; init; } = true;
    /// <summary>
    /// The whole app's size, in percent (Ctrl+Shift+= and -): its text, icons and terminals together, in every window.
    /// </summary>
    public int Zoom { get; init; } = DefaultZoom;
    /// <summary>How bright its text is: steps dimmer or brighter than the theme's own colour, 0 for that colour.</summary>
    public double TextBrightness { get; init; } = SettingValues.TextBrightness.Default;
    /// <summary>How heavy its text is: font weights lighter or bolder than normal, 0 for normal.</summary>
    public int TextWeight { get; init; } = SettingValues.TextWeight.Default;

    public const int DefaultZoom = 100;
    public const int MinZoom = 50;
    public const int MaxZoom = 200;
    /// <summary>A step of Ctrl+Shift+= and - (and of Settings' App size), in percent.</summary>
    public const int ZoomStep = 10;
    /// <summary>
    /// Termilly's shortcuts with keys of the user's own (js/keymap.js, Settings › Keyboard): a shortcut's id to its keys
    /// ("Ctrl+Shift+T"), "" for none. One not here has its default.
    /// </summary>
    public IReadOnlyDictionary<string, string>? Shortcuts { get; init; }

    public InterfaceSettings Normalize() => this with
    {
        Theme = IsThemeId(Theme) ? Theme : SettingValues.Theme.FirstStart,
        ThemeDark = IsPick(ThemeDark) ? ThemeDark : SettingValues.Theme.Dark,
        ThemeLight = IsPick(ThemeLight) ? ThemeLight : SettingValues.Theme.Light,
        CustomThemes = (CustomThemes ?? []).Select(t => t?.Normalize()).OfType<CustomTheme>().Where(t => IsThemeId(t.Id))
            .DistinctBy(t => t.Id).Take(CustomThemeLimits.MaxThemes).ToList(),
        Layout = SettingChecks.OneOf(Layout, SettingValues.Layout.All, SettingValues.Layout.Default),
        MinimalButtons = SettingChecks.OneOf(MinimalButtons ?? "", SettingValues.MinimalButtons.All,
            SettingValues.MinimalButtons.For(SettingChecks.OneOf(Layout, SettingValues.Layout.All, SettingValues.Layout.Default))),
        PaneNames = SettingChecks.OneOf(PaneNames, SettingValues.PaneNames.All, SettingValues.PaneNames.Default),
        ToolbarStyle = SettingChecks.OneOf(ToolbarStyle, SettingValues.ToolbarStyle.All, SettingValues.ToolbarStyle.Default),
        ToolbarForm = SettingChecks.OneOf(ToolbarForm, SettingValues.ToolbarForm.All, SettingValues.ToolbarForm.Default),
        SearchGroups = SettingChecks.OneOf(SearchGroups, SettingValues.SearchGroups.All, SettingValues.SearchGroups.Default),
        WorkspaceLogo = SettingChecks.OneOf(WorkspaceLogo, SettingValues.WorkspaceLogo.All, SettingValues.WorkspaceLogo.Default),
        FocusChatWidth = SettingChecks.OneOf(FocusChatWidth, SettingValues.FocusChatWidth.All, SettingValues.FocusChatWidth.Default),
        FocusChatSides = SettingChecks.OneOf(FocusChatSides, SettingValues.FocusChatSides.All, SettingValues.FocusChatSides.Default),
        PinnedPrompts = SettingChecks.OneOf(PinnedPrompts, SettingValues.PinnedPrompts.All, SettingValues.PinnedPrompts.Default),
        TerminalClose = SettingChecks.OneOf(TerminalClose, SettingValues.TerminalClose.All, SettingValues.TerminalClose.Default),
        TabMark = SettingChecks.OneOf(TabMark, SettingValues.TabMark.All, SettingValues.TabMark.Default),
        FileIcons = SettingChecks.OneOf(FileIcons, SettingValues.FileIcons.All, SettingValues.FileIcons.Default),
        PageColor = SettingChecks.OneOf(PageColor, SettingValues.PageColor.All, SettingValues.PageColor.Default),
        Scrollbars = SettingChecks.OneOf(Scrollbars, SettingValues.Scrollbars.All, SettingValues.Scrollbars.Default),
        RecentlyClosedRows = SettingChecks.OneOf(RecentlyClosedRows, SettingValues.RecentlyClosedRows.All, SettingValues.RecentlyClosedRows.Default),
        SidebarMark = SettingChecks.OneOf(SidebarMark, SettingValues.SidebarMark.All, SettingValues.SidebarMark.Default),
        WorkspaceMark = SettingChecks.OneOf(WorkspaceMark, SettingValues.WorkspaceMark.All, SettingValues.WorkspaceMark.Default),
        SidebarPulls = SettingChecks.OneOf(SidebarPulls, SettingValues.SidebarPulls.All, SettingValues.SidebarPulls.Default),
        MenuPick = SettingChecks.OneOf(MenuPick, SettingValues.MenuPick.All, SettingValues.MenuPick.Default),
        MinimizeTo = SettingChecks.OneOf(MinimizeTo, SettingValues.MinimizeTo.All, SettingValues.MinimizeTo.Default),
        CloseAction = SettingChecks.OneOf(CloseAction, SettingValues.CloseAction.All, SettingValues.CloseAction.Default),
        Font = SettingChecks.Trimmed(Font),
        Zoom = Math.Clamp(Zoom, MinZoom, MaxZoom),
        TextBrightness = SettingValues.TextBrightness.Allowed(TextBrightness),
        TextWeight = SettingValues.TextWeight.Allowed(TextWeight),
        DisabledPlugins = (DisabledPlugins ?? []).Where(id => !string.IsNullOrWhiteSpace(id)).Distinct().Take(MaxDisabledPlugins).ToList(),
        Shortcuts = (Shortcuts ?? new Dictionary<string, string>())
            .Where(s => s.Key.Length is > 0 and <= MaxShortcutText && (s.Value ?? "").Length <= MaxShortcutText)
            .Take(MaxShortcuts).ToDictionary(s => s.Key, s => s.Value ?? ""),
    };

    /// <summary>A theme's id as js/themes.js has them: lowercase letters, digits and hyphens.</summary>
    private static bool IsThemeId(string? id) =>
        id is { Length: > 0 and <= MaxThemeId } && id.All(c => c is >= 'a' and <= 'z' or >= '0' and <= '9' or '-');

    /// <summary>A theme following the system can show: a theme's id, not "system" itself (the page checks its kind).</summary>
    private static bool IsPick(string? id) => IsThemeId(id) && id != SettingValues.Theme.System;
}

/// <summary>The shells on offer: the default, the user's own profiles and notes, shell integration, COM ports and consoles.</summary>
internal sealed record ShellSettings
{
    public const int MaxProfiles = 50;
    private const int MaxSerialPorts = 64;
    private const int MaxNetworkConsoles = 64;
    private const int MaxTags = 8;
    private const int MaxPort = 65535;

    /// <summary>The profile new terminals start with; null: the first one.</summary>
    public string? DefaultProfile { get; init; }
    public IReadOnlyList<CustomProfile>? Profiles { get; init; }
    /// <summary>A note per profile id, pinned to its terminals' headers.</summary>
    public IReadOnlyDictionary<string, string>? Notes { get; init; }
    /// <summary>Shell integration: detected shells mark their prompts and commands.</summary>
    public bool Integration { get; init; } = true;
    /// <summary>Docker containers and Kubernetes pods offered as profiles.</summary>
    public bool DynamicSources { get; init; } = true;
    public IReadOnlyList<SerialSettings>? SerialPorts { get; init; }
    public IReadOnlyList<NetworkConsole>? NetworkConsoles { get; init; }

    public ShellSettings Normalize() => this with
    {
        Profiles = NormalizeProfiles(Profiles),
        SerialPorts = (SerialPorts ?? []).Where(p => p.Port?.StartsWith(Desktop.SerialPorts.ComPrefix, StringComparison.OrdinalIgnoreCase) == true)
            .DistinctBy(p => p.Port.ToUpperInvariant()).Select(Desktop.SerialPorts.Normalize).Take(MaxSerialPorts).ToList(),
        NetworkConsoles = (NetworkConsoles ?? [])
            .Where(c => !string.IsNullOrWhiteSpace(c.Id) && !string.IsNullOrWhiteSpace(c.Name) && Desktop.SshConnections.IsSafe(c.Host) && c.Host.Length > 0 && c.Port is > 0 and <= MaxPort)
            .DistinctBy(c => c.Id)
            .Select(Desktop.SerialPorts.Normalize)
            .Take(MaxNetworkConsoles).ToList(),
    };

    /// <summary>Drops profiles without a name or command, and repeated ids; trims the rest.</summary>
    private static List<CustomProfile> NormalizeProfiles(IReadOnlyList<CustomProfile>? profiles)
    {
        var ids = new HashSet<string>(StringComparer.Ordinal);
        return (profiles ?? [])
            .Where(p => !string.IsNullOrWhiteSpace(p.Name) && !string.IsNullOrWhiteSpace(p.CommandLine) &&
                        !string.IsNullOrWhiteSpace(p.Id) && ids.Add(p.Id))
            .Take(MaxProfiles)
            .Select(p => p with
            {
                Name = p.Name.Trim(),
                CommandLine = p.CommandLine.Trim(),
                WorkingDirectory = SettingChecks.Trimmed(p.WorkingDirectory),
                Environment = p.Environment?
                    .Where(kv => SettingChecks.IsVariableName(kv.Key.Trim()))
                    .GroupBy(kv => kv.Key.Trim(), StringComparer.OrdinalIgnoreCase)
                    .ToDictionary(g => g.Key, g => g.Last().Value ?? "", StringComparer.OrdinalIgnoreCase),
                Tags = p.Tags?.Select(t => t.Trim()).Where(t => t.Length > 0).Distinct().Take(MaxTags).ToList(),
                Icon = SettingChecks.OneOf(p.Icon, SettingValues.ProfileIcon.All, SettingValues.ProfileIcon.Default),
            })
            .ToList();
    }
}

/// <summary>The user's saved commands (snippets) and the patterns watched in the output (triggers).</summary>
internal sealed record CommandSettings
{
    public const int MaxTriggers = 40;
    /// <summary>The longest trigger pattern kept.</summary>
    private const int MaxPattern = 300;

    public IReadOnlyList<SnippetSetting>? Snippets { get; init; }
    public IReadOnlyList<TriggerSetting>? Triggers { get; init; }
    /// <summary>Web pages and programs to start (Actions.cs); Termilly’s own until the user changes them.</summary>
    public IReadOnlyList<ActionSetting>? Actions { get; init; }

    public CommandSettings Normalize() => this with { Triggers = NormalizeTriggers(Triggers), Actions = NormalizeActions(Actions) };

    /// <summary>Drops actions without a name or target or with a repeated id; none saved yet means the defaults.</summary>
    private static List<ActionSetting> NormalizeActions(IReadOnlyList<ActionSetting>? actions)
    {
        var ids = new HashSet<string>(StringComparer.Ordinal);
        return (actions ?? Termilly.Desktop.Actions.Defaults)
            .Where(a => !string.IsNullOrWhiteSpace(a.Id) && !string.IsNullOrWhiteSpace(a.Name) && !string.IsNullOrWhiteSpace(a.Target) && ids.Add(a.Id))
            .Take(Termilly.Desktop.Actions.MaxActions)
            .Select(a => a with
            {
                Name = a.Name.Trim(),
                Target = a.Target.Trim(),
                Arguments = SettingChecks.Trimmed(a.Arguments),
                Shortcut = SettingChecks.Trimmed(a.Shortcut),
            })
            .ToList();
    }

    /// <summary>Drops triggers without a pattern or with a repeated id, caps the pattern, and fixes odd values.</summary>
    private static List<TriggerSetting> NormalizeTriggers(IReadOnlyList<TriggerSetting>? triggers)
    {
        var ids = new HashSet<string>(StringComparer.Ordinal);
        return (triggers ?? [])
            .Where(t => !string.IsNullOrWhiteSpace(t.Pattern) && !string.IsNullOrWhiteSpace(t.Id) && ids.Add(t.Id))
            .Take(MaxTriggers)
            .Select(t => t with
            {
                Pattern = t.Pattern.Length > MaxPattern ? t.Pattern[..MaxPattern] : t.Pattern,
                Action = SettingChecks.OneOf(t.Action, SettingValues.TriggerAction.All, SettingValues.TriggerAction.Default),
                Scope = SettingValues.TriggerScope.IsValid(t.Scope) ? t.Scope : SettingValues.TriggerScope.Default,
                Name = SettingChecks.Trimmed(t.Name),
                Color = SettingChecks.HasColourShape(t.Color) ? t.Color : null,
            })
            .ToList();
    }
}

/// <summary>When a terminal's agent tells the user, and the system-wide "next terminal that needs me" shortcut.</summary>
/// <summary>
/// Clipboard (Clipboard.cs): every copy kept, text and images, to paste any of them later. Copies made in other apps
/// are kept too where the system tells about them (Windows); kept after a restart encrypted with the vault.
/// </summary>
internal sealed record ClipSettings
{
    /// <summary>Copies are kept; off, Clipboard only shows what it already has.</summary>
    public bool Enabled { get; init; } = true;
    /// <summary>Copies made in other apps are kept too, not only Termilly's.</summary>
    public bool OtherApps { get; init; } = true;
    /// <summary>Clips are kept after a restart (encrypted); off, they last until Termilly closes.</summary>
    public bool Keep { get; init; } = true;
    /// <summary>The most clips kept that aren't pinned.</summary>
    public int Limit { get; init; } = SettingValues.ClipLimit.Default;

    public ClipSettings Normalize() => this with { Limit = Math.Clamp(Limit, SettingValues.ClipLimit.Min, SettingValues.ClipLimit.Max) };
}

/// <summary>
/// Termilly on a phone (Phone/PhoneServer.cs, docs/phone.md): off by default; while on, a server on this PC's local
/// network address serves the phone app to paired phones over HTTPS.
/// </summary>
internal sealed record PhoneSettings
{
    public bool Enabled { get; init; }
    public int Port { get; init; } = SettingValues.PhonePort.Default;
    /// <summary>When an agent's news goes to the phones that take alerts (SettingValues.PhoneAlerts).</summary>
    public string Alerts { get; init; } = SettingValues.PhoneAlerts.Always;
    /// <summary>Alerts say only that an agent needs the user or finished: no terminal, workspace or message.</summary>
    public bool HideDetails { get; init; }
    /// <summary>A paired phone may type into a terminal it shows (answers to an agent are always allowed).</summary>
    public bool AllowTyping { get; init; }
    /// <summary>
    /// A paired phone or computer may open workspaces and terminals here. Unset (from before there was this setting), it
    /// starts as Allow typing was, which is what let a phone do it.
    /// </summary>
    public bool? AllowOpening { get; init; }
    /// <summary>A paired phone or computer may close workspaces and terminals here. Unset: as <see cref="AllowOpening"/>.</summary>
    public bool? AllowClosing { get; init; }
    /// <summary>
    /// While typing is allowed, a phone may paste Clipboard's text clips: it gets their first lines (secrets masked) and
    /// asks the PC to paste one, so a clip's text never goes to the phone.
    /// </summary>
    public bool Clips { get; init; } = true;
    /// <summary>A paired computer may open Prompt history for a terminal of this PC it shows (Phone/PcPromptsApi.cs).</summary>
    public bool SharePrompts { get; init; } = true;
    /// <summary>How another computer's terminal opened here is drawn (SettingValues.PcSize).</summary>
    public string PcSize { get; init; } = SettingValues.PcSize.Default;

    public PhoneSettings Normalize() => this with
    {
        Port = Port is >= SettingValues.PhonePort.Min and <= SettingValues.PhonePort.Max ? Port : SettingValues.PhonePort.Default,
        AllowOpening = AllowOpening ?? AllowTyping,
        AllowClosing = AllowClosing ?? AllowTyping,
        Alerts = SettingChecks.OneOf(Alerts, SettingValues.PhoneAlerts.All, SettingValues.PhoneAlerts.Always),
        PcSize = SettingChecks.OneOf(PcSize, SettingValues.PcSize.All, SettingValues.PcSize.Default),
    };
}

internal sealed record NotificationSettings
{
    public bool NeedsInput { get; init; } = true;
    public bool Error { get; init; } = true;
    public bool Done { get; init; } = true;
    public bool JumpHotkey { get; init; }
    /// <summary>A plan's limit reached 80%, reached 95%, or started over (js/limitalerts.js).</summary>
    public bool LimitHigh { get; init; } = true;
    public bool LimitNearlyFull { get; init; } = true;
    public bool LimitReset { get; init; }
    /// <summary>The notification center opens when something needs the user or fails; off, only its button flashes.</summary>
    public bool OpenCenter { get; init; }
    /// <summary>When a terminal's news goes to the notification center (js/inbox.js).</summary>
    public string CenterWhen { get; init; } = SettingValues.CenterWhen.Default;
    /// <summary>What a schedule's row in the notification center shows of its run's output (js/inboxschedule.js).</summary>
    public string ScheduleOutput { get; init; } = SettingValues.ScheduleOutput.Default;
    /// <summary>A click on a closed terminal's notification brings its session back at once; off, it asks first (js/inboxreplies.js).</summary>
    public bool RestoreOnClick { get; init; }
    /// <summary>The sound (wwwroot/sounds, js/sounds.js) when an agent needs the user or wants attention; Off by choosing none.</summary>
    public string SoundNeedsInput { get; init; } = SettingValues.Sound.Ping1;
    /// <summary>When the sounds play (js/sounds.js), by where the user is: the same choices as <see cref="CenterWhen"/>.</summary>
    public string SoundWhen { get; init; } = SettingValues.SoundWhen.Default;
    public string SoundError { get; init; } = SettingValues.Sound.None;
    public string SoundDone { get; init; } = SettingValues.Sound.None;
    /// <summary>When quitting asks first, because something is still running.</summary>
    public string SoundQuit { get; init; } = SettingValues.Sound.None;
    public int SoundVolume { get; init; } = SettingValues.SoundVolume.Default;
    /// <summary>The output the sounds play on (an id from <see cref="Platform.IAudioOutputs"/>); null for the system’s default.</summary>
    public string? SoundDevice { get; init; }

    public NotificationSettings Normalize() => this with
    {
        CenterWhen = SettingChecks.OneOf(CenterWhen, SettingValues.CenterWhen.All, SettingValues.CenterWhen.Default),
        ScheduleOutput = SettingChecks.OneOf(ScheduleOutput, SettingValues.ScheduleOutput.All, SettingValues.ScheduleOutput.Default),
        SoundWhen = SettingChecks.OneOf(SoundWhen, SettingValues.SoundWhen.All, SettingValues.SoundWhen.Default),
        SoundNeedsInput = SettingChecks.OneOf(SoundNeedsInput, SettingValues.Sound.All, SettingValues.Sound.Ping1),
        SoundError = SettingChecks.OneOf(SoundError, SettingValues.Sound.All, SettingValues.Sound.None),
        SoundDone = SettingChecks.OneOf(SoundDone, SettingValues.Sound.All, SettingValues.Sound.None),
        SoundQuit = SettingChecks.OneOf(SoundQuit, SettingValues.Sound.All, SettingValues.Sound.None),
        SoundVolume = Math.Clamp(SoundVolume, SettingValues.SoundVolume.Min, SettingValues.SoundVolume.Max),
        SoundDevice = SettingChecks.Trimmed(SoundDevice),
    };
}

/// <summary>What's kept between runs: the restore at start, history, hidden terminals' scrollback, background shells.</summary>
internal sealed record SessionSettings
{
    public string Restore { get; init; } = SettingValues.RestoreSession.Default;
    public int HistoryDays { get; init; } = SettingValues.HistoryDays.Default;
    /// <summary>Termilly says when history passes <see cref="HistoryWarnGb"/>.</summary>
    public bool HistoryWarn { get; init; } = true;
    public int HistoryWarnGb { get; init; } = SettingValues.HistoryWarnGb.Default;
    public int HiddenScrollback { get; init; } = SettingValues.HiddenScrollback.Default;
    /// <summary>Closed terminals' output is kept in the history.</summary>
    public bool SaveOutput { get; init; } = true;
    /// <summary>Secrets are redacted from what's kept.</summary>
    public bool RedactSecrets { get; init; }
    /// <summary>Shells keep running in the background host after the window closes.</summary>
    public bool BackgroundShells { get; init; }
    public bool BackgroundAtSignIn { get; init; }

    public SessionSettings Normalize() => this with
    {
        Restore = SettingChecks.OneOf(Restore, SettingValues.RestoreSession.All, SettingValues.RestoreSession.Default),
        HistoryDays = HistoryDays < 0 ? SettingValues.HistoryDays.Default : Math.Min(HistoryDays, SettingValues.HistoryDays.Max),
        HistoryWarnGb = Math.Clamp(HistoryWarnGb, SettingValues.HistoryWarnGb.Min, SettingValues.HistoryWarnGb.Max),
        HiddenScrollback = SettingChecks.OneOf(HiddenScrollback, SettingValues.HiddenScrollback.All, SettingValues.HiddenScrollback.Default),
    };
}

/// <summary>Production safety: the environments terminals can be on, pasting into them, and the paste warning.</summary>
internal sealed record SafetySettings
{
    public IReadOnlyList<EnvironmentSetting>? Environments { get; init; }
    public string ProdPaste { get; init; } = SettingValues.ProdPaste.Default;
    public bool ProdTint { get; init; }
    public bool PasteWarning { get; init; } = true;
    /// <summary>The terminals (profile ids) the paste warning is off for.</summary>
    public IReadOnlyList<string>? PasteWarningOff { get; init; }

    public SafetySettings Normalize() => this;
}

/// <summary>SSH: keepalives, reconnecting, tmux on each host, the connections and port forwards defined in Settings.</summary>
internal sealed record SshSettings
{
    public bool KeepAlive { get; init; } = true;
    public bool Reconnect { get; init; } = true;
    /// <summary>A host's tmux session to attach to, by profile id.</summary>
    public IReadOnlyDictionary<string, string>? Attach { get; init; }
    public IReadOnlyList<SshConnection>? Connections { get; init; }
    public IReadOnlyList<PortForward>? Forwards { get; init; }

    public SshSettings Normalize() => this with
    {
        Connections = Desktop.SshConnections.Normalize(Connections),
        Forwards = Desktop.SshConnections.Normalize(Forwards),
    };
}

/// <summary>Coding agents: the hooks, how many run before idle ones hibernate, reading terminals, the API, cost and usage.</summary>
internal sealed record AgentSettings
{
    /// <summary>The most repositories with a set-up command of their own, and the longest a folder or a command may be.</summary>
    private const int MaxSetupCommands = 200;
    private const int MaxSetupText = 2000;
    private const int MaxBranchNames = 80;

    /// <summary>Agent integration: Claude Code's hooks in Termilly's terminals.</summary>
    public bool Integration { get; init; } = true;
    public int Limit { get; init; } = SettingValues.AgentLimit.Default;
    /// <summary>A terminal lets agents read it unless it's SSH, production or sensitive.</summary>
    public bool ReadDefault { get; init; } = true;
    /// <summary>Scripts and agents may type into terminals (Settings › Terminal › API).</summary>
    public bool ApiAllowInput { get; init; }
    /// <summary>The sidebar's agent activity line.</summary>
    public string Line { get; init; } = SettingValues.AgentLine.Default;
    public string CostDisplay { get; init; } = SettingValues.CostDisplay.Default;
    /// <summary>A Claude Code terminal's status bar shows its session: model, context, tokens.</summary>
    public bool ClaudeUsage { get; init; } = true;
    /// <summary>A Codex terminal's status bar shows its session (read from Codex's rollout files).</summary>
    public bool CodexUsage { get; init; } = true;
    /// <summary>A GitHub Copilot terminal's status bar shows its session (read from Copilot's session events).</summary>
    public bool CopilotUsage { get; init; } = true;
    /// <summary>An OpenCode terminal's status bar shows its session (OpenCode's own export of it).</summary>
    public bool OpenCodeUsage { get; init; } = true;
    /// <summary>The plan's 5-hour and weekly limits, Claude's and Codex's.</summary>
    public bool ClaudeLimits { get; init; } = true;
    /// <summary>
    /// The limits asked for while Termilly is in front, so they're always there: Codex's for free, Claude's with a tiny
    /// Haiku prompt at most every 15 minutes (Features/PlanRefresh.cs).
    /// </summary>
    public bool RefreshLimits { get; init; } = true;
    /// <summary>
    /// An agent terminal the user didn't name is called after its task: a name in a few words its agent gives the session's
    /// topic after each prompt (Features/TaskNames.cs), and the first prompt's first words until one comes (js/taskname.js). Its prompts get
    /// short lines the same way, where they're listed (Features/PromptLines.cs).
    /// </summary>
    public bool NameByTask { get; init; } = true;
    /// <summary>An agent's background tasks as rows under its terminal in the sidebar (Features/BackgroundTasks.cs).</summary>
    public bool TasksInSidebar { get; init; } = true;
    /// <summary>An agent's background tasks as a chip in its terminal's bar, which lists them.</summary>
    public bool TasksInBar { get; init; } = true;
    /// <summary>Where the task viewer shows a subagent or background task (js/taskviewer.js).</summary>
    public string TaskView { get; init; } = SettingValues.TaskView.Default;
    /// <summary>
    /// Each repository's set-up command, by its folder (js/worktreesetuprules.js repoKey): run in a new worktree
    /// before its agent starts (WorktreeSetup.cs).
    /// </summary>
    public IReadOnlyDictionary<string, string>? SetupCommands { get; init; }
    /// <summary>How the branch of an agent's worktree is named; null: SettingValues.AgentBranchNames.Default.</summary>
    public string? BranchNames { get; init; }
    /// <summary>How many worktrees agents may work in at once; 0: no limit.</summary>
    public int WorktreeLimit { get; init; } = SettingValues.AgentWorktreeLimit.Default;
    /// <summary>What happens once a prompt went to a new agent (SettingValues.AfterSending): as last picked in the prompt box's menu.</summary>
    public string AfterSending { get; init; } = SettingValues.AfterSending.Default;
    /// <summary>A prompt that goes to a new worktree takes the uncommitted files along: as last picked in the prompt box's menu.</summary>
    public bool CopyUncommitted { get; init; } = true;
    /// <summary>The switches there were before <see cref="AfterMerge"/>: read once into it, then not written again.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public bool? MergeRemovesWorktree { get; init; }
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public bool? MergeDeletesBranch { get; init; }
    /// <summary>What Merge and close on the done card leaves, Keep removing the worktree too (Merge keeps it all), and a merge picked in the pull request dialog (SettingValues.AfterMerge); null in a file from before it.</summary>
    public string? AfterMerge { get; init; }
    /// <summary>How the done card merges a branch (SettingValues.MergeKind).</summary>
    public string MergeKind { get; init; } = SettingValues.MergeKind.Default;
    /// <summary>A merge from the done card first brings its target's new commits into the branch, without asking (js/worktreedone.js mergeAsking).</summary>
    public bool UpdateBeforeMerge { get; init; }
    /// <summary>Whose chat a child terminal's done card is in (SettingValues.ChildCard).</summary>
    public string ChildCard { get; init; } = SettingValues.ChildCard.Default;
    /// <summary>Which way the done card picks first (SettingValues.FinishSuggest).</summary>
    public string FinishSuggest { get; init; } = SettingValues.FinishSuggest.Default;
    /// <summary>The way last picked on a done card, by repository folder (js/worktreesetuprules.js repoKey).</summary>
    public IReadOnlyDictionary<string, string>? FinishLast { get; init; }
    /// <summary>The reviewer last picked on a done card's Review first, by repository folder.</summary>
    public IReadOnlyDictionary<string, AgentPick>? FinishReviewer { get; init; }
    /// <summary>Pull requests opened from the done card start as drafts.</summary>
    public bool DraftPullRequests { get; init; }
    /// <summary>The agent guides the user edited, by kind (SettingValues.GuideKind); the rest are our defaults.</summary>
    public IReadOnlyDictionary<string, GuideEdit>? Guides { get; init; }
    /// <summary>The permission dialog shows a command as written, or as steps (js/compactpreview.js).</summary>
    public string AskView { get; init; } = SettingValues.AskView.Default;

    /// <summary>The view agents in new terminals open in (js/agentview.js).</summary>
    public string OpenIn { get; init; } = SettingValues.AgentView.Default;
    /// <summary>What the Custom view shows, for all agents and for the ones set apart (Settings › Appearance › Agents).</summary>
    public CustomView CustomView { get; init; } = new();
    /// <summary>How the Chat view draws an agent's steps.</summary>
    public string ViewStyle { get; init; } = SettingValues.AgentStyle.Default;
    /// <summary>How it groups them (<see cref="SettingValues.StepGroups"/>).</summary>
    public string StepGroups { get; init; } = SettingValues.StepGroups.Default;
    /// <summary>How a code block in a reply shows at first.</summary>
    public string CodeStart { get; init; } = SettingValues.CodeStep.Default;
    /// <summary>How long a collapsed code block's title bar is.</summary>
    public string CodeBar { get; init; } = SettingValues.CodeBar.Default;
    /// <summary>The Chat view's font (js/agentfont.js); null: the terminals'.</summary>
    public string? Font { get; init; }
    /// <summary>The Chat view's text size in pixels; null: the terminals'.</summary>
    public double? FontSize { get; init; }
    /// <summary>How bright its text is: steps dimmer or brighter than the theme's own colour, 0 for that colour.</summary>
    public double TextBrightness { get; init; } = SettingValues.TextBrightness.Default;
    /// <summary>How heavy its text is: font weights lighter or bolder than normal, 0 for normal.</summary>
    public int TextWeight { get; init; } = SettingValues.TextWeight.Default;

    /// <summary>Views there were before the Custom one, which shows what they did: a line per step, or only what's said.</summary>
    private const string OldSteps = "compact";
    private const string OldMessages = "messages";

    /// <summary>
    /// Whether the Custom view is as it starts. Messages had no steps, so the Custom view that takes its place starts
    /// without them, but not once the user has picked its lines.
    /// </summary>
    /// <summary>What the switches there were before said a merge leaves (the branch went with the worktree unless turned off).</summary>
    private string OldAfterMerge => MergeRemovesWorktree != true ? SettingValues.AfterMerge.Keep
        : MergeDeletesBranch == false ? SettingValues.AfterMerge.Remove : SettingValues.AfterMerge.RemoveBranch;

    private bool CustomIsUnset => CustomView is null || (CustomView.Agents is null or { Count: 0 } && (CustomView.All ?? new()) == new ViewPicks());

    public AgentSettings Normalize() => this with
    {
        OpenIn = OpenIn is OldSteps or OldMessages
            ? SettingValues.AgentView.Custom
            : SettingChecks.OneOf(OpenIn, SettingValues.AgentView.All, SettingValues.AgentView.Default),
        CustomView = (OpenIn == OldMessages && CustomIsUnset ? new CustomView { All = ViewPicks.WithoutSteps } : CustomView ?? new()).Normalize(),
        ViewStyle = SettingChecks.OneOf(ViewStyle, SettingValues.AgentStyle.All, SettingValues.AgentStyle.Default),
        StepGroups = SettingChecks.OneOf(StepGroups, SettingValues.StepGroups.All, SettingValues.StepGroups.Default),
        CodeStart = SettingChecks.OneOf(CodeStart, SettingValues.CodeStep.All, SettingValues.CodeStep.Default),
        CodeBar = SettingChecks.OneOf(CodeBar, SettingValues.CodeBar.All, SettingValues.CodeBar.Default),
        Font = SettingChecks.Trimmed(Font),
        FontSize = FontSize is { } size ? TerminalSettings.AllowedFontSize(size) : null,
        TextBrightness = SettingValues.TextBrightness.Allowed(TextBrightness),
        TextWeight = SettingValues.TextWeight.Allowed(TextWeight),
        AskView = SettingChecks.OneOf(AskView, SettingValues.AskView.All, SettingValues.AskView.Default),
        TaskView = SettingChecks.OneOf(TaskView, SettingValues.TaskView.All, SettingValues.TaskView.Default),
        BranchNames = SettingChecks.Trimmed(BranchNames) is { Length: > 0 and <= MaxBranchNames } names && names.Contains(SettingValues.AgentBranchNames.Task, StringComparison.Ordinal) ? names : null,
        WorktreeLimit = SettingChecks.OneOf(WorktreeLimit, SettingValues.AgentWorktreeLimit.All, SettingValues.AgentWorktreeLimit.Default),
        AfterSending = SettingChecks.OneOf(AfterSending, SettingValues.AfterSending.All, SettingValues.AfterSending.Default),
        AfterMerge = SettingChecks.OneOf(AfterMerge ?? OldAfterMerge, SettingValues.AfterMerge.All, SettingValues.AfterMerge.Default),
        MergeRemovesWorktree = null,
        MergeDeletesBranch = null,
        MergeKind = SettingChecks.OneOf(MergeKind, SettingValues.MergeKind.All, SettingValues.MergeKind.Default),
        FinishSuggest = SettingChecks.OneOf(FinishSuggest, SettingValues.FinishSuggest.All, SettingValues.FinishSuggest.Default),
        ChildCard = SettingChecks.OneOf(ChildCard, SettingValues.ChildCard.All, SettingValues.ChildCard.Default),
        FinishLast = (FinishLast ?? new Dictionary<string, string>())
            .Where(c => c.Key.Length is > 0 and <= MaxSetupText && SettingValues.FinishRoute.All.Contains(c.Value))
            .Take(MaxSetupCommands).ToDictionary(c => c.Key, c => c.Value),
        Guides = (Guides ?? new Dictionary<string, GuideEdit>())
            .Select(g => (g.Key, Edit: g.Value?.Normalize()))
            .Where(g => SettingValues.GuideKind.All.Contains(g.Key) && g.Edit is not null)
            .ToDictionary(g => g.Key, g => g.Edit!),
        FinishReviewer = (FinishReviewer ?? new Dictionary<string, AgentPick>())
            .Select(c => (c.Key, Pick: c.Value?.Normalize()))
            .Where(c => c.Key.Length is > 0 and <= MaxSetupText && c.Pick is not null)
            .Take(MaxSetupCommands).ToDictionary(c => c.Key, c => c.Pick!),
        SetupCommands = (SetupCommands ?? new Dictionary<string, string>())
            .Where(c => c.Key.Length is > 0 and <= MaxSetupText && !string.IsNullOrWhiteSpace(c.Value) && c.Value.Length <= MaxSetupText)
            .Take(MaxSetupCommands).ToDictionary(c => c.Key, c => c.Value.Trim()),
        Limit = SettingChecks.OneOf(Limit, SettingValues.AgentLimit.All, SettingValues.AgentLimit.Default),
        // The old "This workspace" choice is gone: it shows everywhere now.
        Line = SettingChecks.OneOf(Line, SettingValues.AgentLine.All, SettingValues.AgentLine.Default),
    };
}

/// <summary>The change preview (Changes/, js/preview.js): where it opens, what it compares, and how it shows a change.</summary>
internal sealed record ChangeSettings
{
    public bool Enabled { get; init; } = true;
    public string Placement { get; init; } = SettingValues.ChangePlacement.Default;
    /// <summary>File paths in a terminal open the preview (Ctrl+click).</summary>
    public bool Links { get; init; } = true;
    public bool Button { get; init; } = true;
    public bool Shortcut { get; init; } = true;
    public string Source { get; init; } = SettingValues.ChangeSource.Default;
    public string Compare { get; init; } = SettingValues.ChangeCompare.Default;
    public string Keep { get; init; } = SettingValues.ChangeKeep.Default;
    public int Context { get; init; } = SettingValues.ChangeContext.Default;
    public bool Highlight { get; init; } = true;
    public bool Wrap { get; init; }
    public int MaxFileKb { get; init; } = SettingValues.ChangeMaxFileKb.Default;
    public string Layout { get; init; } = SettingValues.ChangeLayout.Default;
    public string Follow { get; init; } = SettingValues.ChangeFollow.Default;
    public string NewFile { get; init; } = SettingValues.ChangeNewFile.Default;
    /// <summary>Files a shell command made or changed are listed too.</summary>
    public bool ShellFiles { get; init; } = true;

    public ChangeSettings Normalize() => this with
    {
        Placement = SettingChecks.OneOf(Placement, SettingValues.ChangePlacement.All, SettingValues.ChangePlacement.Default),
        Source = SettingChecks.OneOf(Source, SettingValues.ChangeSource.All, SettingValues.ChangeSource.Default),
        Compare = SettingChecks.OneOf(Compare, SettingValues.ChangeCompare.All, SettingValues.ChangeCompare.Default),
        Keep = SettingChecks.OneOf(Keep, SettingValues.ChangeKeep.All, SettingValues.ChangeKeep.Default),
        Context = SettingChecks.OneOf(Context, SettingValues.ChangeContext.All, SettingValues.ChangeContext.Default),
        MaxFileKb = SettingChecks.OneOf(MaxFileKb, SettingValues.ChangeMaxFileKb.All, SettingValues.ChangeMaxFileKb.Default),
        Layout = SettingChecks.OneOf(Layout, SettingValues.ChangeLayout.All, SettingValues.ChangeLayout.Default),
        Follow = SettingChecks.OneOf(Follow, SettingValues.ChangeFollow.All, SettingValues.ChangeFollow.Default),
        NewFile = SettingChecks.OneOf(NewFile, SettingValues.ChangeNewFile.All, SettingValues.ChangeNewFile.Default),
    };
}

/// <summary>Termilly's integration on servers: whether each host has it set up (RemoteIntegration).</summary>
internal sealed record RemoteSettings
{
    /// <summary>The setup's state, by host profile id.</summary>
    public IReadOnlyDictionary<string, string>? Setup { get; init; }

    public RemoteSettings Normalize() => this;
}

/// <summary>What the page remembers rather than what the user sets: the tour, the Remote section, the window's colours.</summary>
internal sealed record UiState
{
    public bool TourSeen { get; init; }
    /// <summary>The sidebar's Remote section (js/remote.js): pinned hosts (profile ids).</summary>
    public IReadOnlyList<string>? RemotePinned { get; init; }
    /// <summary>When each host was last opened (ms).</summary>
    public IReadOnlyDictionary<string, long>? RemoteRecent { get; init; }
    /// <summary>The theme's window colours, saved by the page (js/themes.js) for the window and loader at start-up.</summary>
    public ThemeWindowColors? WindowColors { get; init; }
    public bool StopAgentConfirmed { get; init; }
    /// <summary>An update the user chose to skip.</summary>
    public string? SkippedVersion { get; init; }
    /// <summary>The version whose What's new was last shown and closed (js/whatsnew.js); none before the first.</summary>
    public string? WhatsNewSeen { get; init; }
    /// <summary>What's new doesn't open by itself after an update (its Show this after updates, unticked).</summary>
    public bool WhatsNewOff { get; init; }
    /// <summary>The sections folded in the Git window's Changes (js/gitfolds.js).</summary>
    public IReadOnlyList<string>? GitFolded { get; init; }

    public UiState Normalize() => this with
    {
        WindowColors = WindowColors is { } colors && new[] { colors.Background, colors.Frame, colors.Text, colors.Accent }.All(SettingChecks.IsHexColour)
            ? colors : null,
    };
}

/// <summary>Data the page keeps in the settings file: the agent cost ledger, and the values last used in snippets.</summary>
internal sealed record SettingsData
{
    public IReadOnlyDictionary<string, CostDay>? CostLedger { get; init; }
    /// <summary>Each snippet's variables, as last filled in.</summary>
    public IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>? SnippetValues { get; init; }
    /// <summary>When each snippet or task was last run (Unix ms), for the snippets list's order.</summary>
    public IReadOnlyDictionary<string, long>? SnippetUsed { get; init; }

    public SettingsData Normalize() => this;
}

/// <summary>The checks the groups share.</summary>
internal static class SettingChecks
{
    /// <summary>A colour as #RRGGBB.</summary>
    private const int HexColourLength = 7;
    private const char HexColourMark = '#';

    /// <summary>The value when it's one of the allowed ones, else the default.</summary>
    public static T OneOf<T>(T value, IReadOnlyList<T> allowed, T fallback) => allowed.Contains(value) ? value : fallback;

    /// <summary>The text trimmed; null when there's none.</summary>
    public static string? Trimmed(string? text) => string.IsNullOrWhiteSpace(text) ? null : text.Trim();

    /// <summary>Shaped like #RRGGBB (a trigger's colour, which the page checks itself).</summary>
    public static bool HasColourShape(string? value) => value is { Length: HexColourLength } && value[0] == HexColourMark;

    public static bool IsHexColour(string? value) =>
        value is { Length: HexColourLength } && value[0] == HexColourMark && value.Skip(1).All(Uri.IsHexDigit);

    /// <summary>A name Windows accepts for an environment variable (no '=', not empty).</summary>
    public static bool IsVariableName(string name) => name.Length > 0 && !name.Contains('=') && !name.Contains('\0');
}
