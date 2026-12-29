namespace Termilly.Desktop;

/// <summary>
/// The values each setting with a fixed set of them can take, as saved in settings.json and as the page's Settings
/// offers them (js/settings.js). <c>All</c> is what <see cref="AppSettings.Normalize"/> accepts; anything else
/// becomes <c>Default</c>.
/// </summary>
internal static partial class SettingValues
{
    /// <summary>The colour theme: these, or one of js/themes.js's ids (a plugin's too).</summary>
    public static class Theme
    {
        public const string Dark = "dark";
        public const string Light = "light";
        /// <summary>Follow the system's light or dark mode.</summary>
        public const string System = "system";
        public const string Default = Dark;
        /// <summary>
        /// What a settings file without a theme has: Dark on Windows, the system's light or dark mode on Linux and macOS
        /// (an invalid saved theme becomes it too). A new installation on Windows starts in Graphite (NewInstallDefaults).
        /// </summary>
        public static string FirstStart => OperatingSystem.IsWindows() ? Dark : System;
    }

    /// <summary>
    /// The window around the terminals (Settings › Appearance): Normal, with the title bar, sidebar and toolbar; or
    /// Minimal, a thin strip and a floating dock, the terminals taking the rest (js/minimal.js).
    /// </summary>
    public static class Layout
    {
        public const string Normal = "normal";
        public const string Minimal = "minimal";
        public const string Default = Normal;
        public static readonly IReadOnlyList<string> All = [Normal, Minimal];
    }

    /// <summary>
    /// How a tab group marks its shown tab (css/terminals.css), in Normal and Minimal: an accent line under its name,
    /// the tab's outline in the accent, one accent outline around the tab and its terminal, or that in the soft ring a
    /// terminal in use has.
    /// </summary>
    public static class TabMark
    {
        public const string Line = "line";
        public const string Outline = "outline";
        public const string Joined = "joined";
        public const string Soft = "soft";
        public const string Default = Line;
        public static readonly IReadOnlyList<string> All = [Line, Outline, Joined, Soft];
    }

    /// <summary>
    /// How the Files panel colours its icons (css/fileicons.css): Line, folders in the accent and each kind of file's
    /// mark in a terminal colour; or Quiet, all grey but the marks of files the Notepad opens, in the accent.
    /// </summary>
    public static class FileIcons
    {
        public const string Line = "line";
        public const string Quiet = "quiet";
        public const string Default = Line;
        public static readonly IReadOnlyList<string> All = [Line, Quiet];
    }

    /// <summary>
    /// What a page with no terminals on it (an empty workspace, New workspace, a chat in Focus) has behind it, in Normal
    /// (js/panelgaps.js): the window's colour, or that of the lines between panels.
    /// </summary>
    public static class PageColor
    {
        public const string Window = "window";
        public const string Lines = "lines";
        public const string Default = Window;
        public static readonly IReadOnlyList<string> All = [Window, Lines];
    }

    /// <summary>How every scrollbar looks (js/scrollbarlook.js): as wide as a terminal's, or a thin line in the accent colour.</summary>
    public static class Scrollbars
    {
        public const string Standard = "standard";
        public const string Minimal = "minimal";
        public const string Default = Standard;
        public static readonly IReadOnlyList<string> All = [Standard, Minimal];
    }

    /// <summary>Where Minimal keeps the title bar's buttons: in its strip, or a floating dock (js/stripbuttons.js, js/dock.js).</summary>
    public static class MinimalButtons
    {
        public const string Strip = "strip";
        public const string Dock = "dock";
        public static readonly IReadOnlyList<string> All = [Strip, Dock];
        /// <summary>Minimal had only the dock before: whoever is on Minimal keeps it, a new Minimal setup gets the strip.</summary>
        public static string For(string layout) => layout == Layout.Minimal ? Dock : Strip;
    }

    /// <summary>
    /// How Minimal shows a terminal's name and buttons: on a quiet line over it, or on a bar that shows while the
    /// mouse is near its top.
    /// </summary>
    public static class PaneNames
    {
        public const string Line = "line";
        public const string Hover = "hover";
        public const string Default = Line;
        public static readonly IReadOnlyList<string> All = [Line, Hover];
    }

    /// <summary>
    /// How the sidebar marks the terminal you're in (css/sidebarmark.css): the accent's background on it, a row from edge to
    /// edge with an accent bar, its whole workspace as a block, or only a short accent bar.
    /// </summary>
    public static class SidebarMark
    {
        public const string Terminal = "terminal";
        public const string Row = "row";
        public const string Block = "block";
        public const string Bar = "bar";
        public const string Default = Terminal;
        public static readonly IReadOnlyList<string> All = [Terminal, Row, Block, Bar];
    }

    /// <summary>
    /// How the sidebar marks the open workspace while the terminal you're in shows under it (css/sidebarmark.css): the
    /// terminal's own mark (<see cref="SidebarMark"/>) but softer, only its name in the accent colour, or
    /// neither.
    /// </summary>
    public static class WorkspaceMark
    {
        public const string Soft = "soft";
        public const string Name = "name";
        public const string Normal = "normal";
        public const string Default = Soft;
        public static readonly IReadOnlyList<string> All = [Soft, Name, Normal];
    }

    /// <summary>
    /// Where a branch's pull request shows in the sidebar: a sign and its number on the terminal's own row, a line of words
    /// under it, or not at all (js/pullstatusrows.js).
    /// </summary>
    public static class SidebarPulls
    {
        public const string Row = "row";
        public const string Line = "line";
        public const string Off = "off";
        public const string Default = Row;
        public static readonly IReadOnlyList<string> All = [Row, Line, Off];
    }

    /// <summary>
    /// How a menu that picks one of several (a dropdown, the workspace list) marks the one chosen: a tick beside it, or a
    /// soft or solid accent background on it.
    /// </summary>
    public static class MenuPick
    {
        public const string Check = "check";
        public const string Soft = "soft";
        public const string Solid = "solid";
        public const string Default = Check;
        public static readonly IReadOnlyList<string> All = [Check, Soft, Solid];
    }

    public static class CursorStyle
    {
        public const string Bar = "bar";
        public const string Block = "block";
        public const string Underline = "underline";
        public const string Default = Bar;
        public static readonly IReadOnlyList<string> All = [Bar, Block, Underline];
    }

    /// <summary>
    /// How terminal text is anti-aliased. ClearType's coloured fringes make coloured text (prompts, ls --color) look
    /// blurry on a dark background, so greyscale is the default.
    /// </summary>
    public static class TextSmoothing
    {
        public const string Grayscale = "grayscale";
        public const string ClearType = "cleartype";
        public const string Default = Grayscale;
        public static readonly IReadOnlyList<string> All = [Grayscale, ClearType];
    }

    /// <summary>
    /// When an agent's news goes to the phones (Settings › Phone): always (but not to a phone with the app open, which
    /// shows it itself), only once the user is away from the PC, or never.
    /// </summary>
    public static class PhoneAlerts
    {
        public const string Away = "away";
        public const string Always = "always";
        public const string Off = "off";
        public static readonly IReadOnlyList<string> All = [Away, Always, Off];
    }

    /// <summary>
    /// How another computer's terminal opened here is drawn (Settings › Remote): it keeps that computer's size (the
    /// default: nothing changes there, and every computer showing it shows the same), or fits this computer (the terminal
    /// there takes this one's size while it's on screen here).
    /// </summary>
    public static class PcSize
    {
        public const string Fit = "fit";
        public const string Keep = "keep";
        public const string Default = Keep;
        public static readonly IReadOnlyList<string> All = [Fit, Keep];
    }

    /// <summary>
    /// Where a new terminal opens (js/panes.js): beside the terminal in use, or as a tab with it. A split asked for by
    /// name (Split right, Split down) is a split either way.
    /// </summary>
    public static class NewTerminals
    {
        public const string Split = "split";
        public const string Tab = "tab";
        public const string Default = Split;
        public static readonly IReadOnlyList<string> All = [Split, Tab];
    }

    /// <summary>What opens a web address in a terminal: Ctrl+click (a plain click stays for selecting), or a click.</summary>
    public static class LinkClick
    {
        public const string Ctrl = "ctrl";
        public const string Click = "click";
        public const string Default = Ctrl;
        public static readonly IReadOnlyList<string> All = [Ctrl, Click];
    }

    /// <summary>
    /// How many days history is kept (closed terminals and their output, the commands run): any number the user picks,
    /// in days or months (30 days each), or Forever. Nothing else limits it.
    /// </summary>
    public static class HistoryDays
    {
        public const int Default = 30;
        public const int Forever = 0;
        public const int Max = 36_500;
        public const int DaysPerMonth = 30;
    }

    /// <summary>How many closed agents the sidebar's Recently closed Agents group lists; Show all opens the rest in search.</summary>
    public static class RecentlyClosedRows
    {
        public const int Default = 5;
        /// <summary>The choices Settings offers.</summary>
        public static readonly IReadOnlyList<int> All = [Default, 10, 20, 50];
    }

    /// <summary>The most clips Clipboard keeps that aren't pinned (Settings › Terminal › Clipboard).</summary>
    public static class ClipLimit
    {
        public const int Default = 100;
        public const int Min = 10;
        public const int Max = 1_000;
        /// <summary>The choices Settings offers.</summary>
        public static readonly IReadOnlyList<int> All = [50, Default, 250, 500, Max];
    }

    /// <summary>The port Remote access listens on (Settings › Remote): the unprivileged ones, and the one a computer tries when none is typed.</summary>
    public static class PhonePort
    {
        public const int Default = 8765;
        public const int Min = 1024;
        public const int Max = 65535;
    }

    /// <summary>The size history may reach before Termilly says so (History › Warn me when history passes), in GB.</summary>
    public static class HistoryWarnGb
    {
        public const int Default = 2;
        public const int Min = 1;
        public const int Max = 1000;
    }

    /// <summary>What the window's Minimize does: the taskbar, or the tray (Windows, TrayIcon.cs).</summary>
    public static class MinimizeTo
    {
        public const string Taskbar = "taskbar";
        public const string Tray = "tray";
        public const string Default = Taskbar;
        public static readonly IReadOnlyList<string> All = [Taskbar, Tray];
    }

    /// <summary>What the window's Close does: quit Termilly, or keep it running in the tray (Windows, TrayIcon.cs).</summary>
    public static class CloseAction
    {
        public const string Quit = "quit";
        public const string Tray = "tray";
        public const string Default = Quit;
        public static readonly IReadOnlyList<string> All = [Quit, Tray];
    }

    /// <summary>Scrollback for terminals in workspaces out of sight: 0 keeps the normal amount.</summary>
    public static class HiddenScrollback
    {
        public const int Default = 0;
        public static readonly IReadOnlyList<int> All = [Default, 5_000, 1_000];
    }

    /// <summary>At start: terminals with their last output and command, the layout alone, or a fresh workspace.</summary>
    public static class RestoreSession
    {
        public const string Scrollback = "scrollback";
        public const string Layout = "layout";
        public const string Off = "off";
        public const string Default = Scrollback;
        public static readonly IReadOnlyList<string> All = [Scrollback, Layout, Off];
    }

    /// <summary>Claude Code sessions kept running before idle ones hibernate (js/hibernate.js); 0: no limit.</summary>
    public static class AgentLimit
    {
        public const int Default = 12;
        public static readonly IReadOnlyList<int> All = [0, 4, 8, Default];
    }

    /// <summary>When pasting into a production terminal asks first (js/environments.js decides; the host only keeps it).</summary>
    public static class ProdPaste
    {
        public const string Always = "always";
        /// <summary>Several lines, or one with a risky word.</summary>
        public const string Multiline = "multiline";
        /// <summary>A line with a risky word (rm, drop, delete).</summary>
        public const string Dangerous = "dangerous";
        public const string Never = "never";
        public const string Default = Always;
    }

    /// <summary>The sidebar's agent activity line, in every workspace or nowhere.</summary>
    public static class AgentLine
    {
        public const string On = "on";
        public const string Off = "off";
        public const string Default = On;
        public static readonly IReadOnlyList<string> All = [On, Off];
    }

    /// <summary>How the permission dialog shows a command an agent asks to run: as written, or read out as steps.</summary>
    public static class AskView
    {
        public const string Command = "command";
        public const string Steps = "steps";
        public const string Default = Command;
        public static readonly IReadOnlyList<string> All = [Command, Steps];
    }

    /// <summary>Where a subagent or background task shows live, its row clicked: beside its agent's terminal, or below it.</summary>
    public static class TaskView
    {
        public const string Beside = "beside";
        public const string Below = "below";
        public const string Default = Beside;
        public static readonly IReadOnlyList<string> All = [Beside, Below];
    }

    /// <summary>What an agent's use shows as: dollars, tokens, or nothing.</summary>
    public static class CostDisplay
    {
        public const string Cost = "cost";
        public const string Tokens = "tokens";
        public const string Off = "off";
        public const string Default = Cost;
    }

    /// <summary>What a trigger does with a line that matches (js/triggers.js).</summary>
    public static class TriggerAction
    {
        public const string Highlight = "highlight";
        /// <summary>Highlight, and keep it in the captured-lines panel.</summary>
        public const string Capture = "capture";
        public const string Notify = "notify";
        public const string Attention = "attention";
        public const string Default = Highlight;
        public static readonly IReadOnlyList<string> All = [Highlight, Capture, Notify, Attention];
    }

    /// <summary>Which terminals a trigger watches: all, tag:&lt;name&gt; or profile:&lt;id&gt;.</summary>
    public static class TriggerScope
    {
        public const string All = "all";
        public const string TagPrefix = "tag:";
        public const string ProfilePrefix = "profile:";
        public const string Default = All;

        public static bool IsValid(string? scope) =>
            scope is All || scope?.StartsWith(TagPrefix, StringComparison.Ordinal) == true || scope?.StartsWith(ProfilePrefix, StringComparison.Ordinal) == true;
    }

    /// <summary>The badge a custom shell shows.</summary>
    public static class ProfileIcon
    {
        public const string Default = ProfileIcons.Custom;
        public static readonly IReadOnlyList<string> All =
            [ProfileIcons.Custom, ProfileIcons.PowerShell, ProfileIcons.Cmd, ProfileIcons.Bash, ProfileIcons.Wsl, ProfileIcons.Ssh];
    }

    /// <summary>
    /// What a snippet is (js/snippetkinds.js): a command, run at a shell's prompt, or a prompt, put in an agent's input.
    /// A snippet without a kind is a command, as every snippet was before prompts.
    /// </summary>
    public static class SnippetKind
    {
        public const string Command = "command";
        public const string Prompt = "prompt";
        public const string Default = Command;
        public static readonly IReadOnlyList<string> All = [Command, Prompt];
    }
}
