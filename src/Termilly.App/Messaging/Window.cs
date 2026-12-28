namespace Termilly.Desktop.Messaging;

// The window and the page's life: the title bar, start-up, notifications, links, folders and dialogs.

/// <summary>What the page's title bar asks the window to do (the "window" message's action).</summary>
internal static class WindowActions
{
    public const string Minimize = "minimize";
    public const string Maximize = "maximize";
    public const string Close = "close";
    /// <summary>Quit Termilly, whatever Close does (the palette's "Quit Termilly").</summary>
    public const string Quit = "quit";
    public const string Drag = "drag";
    public const string Resize = "resize";
    /// <summary>
    /// A window to the front: the page's own one (js/windows.js) the message names, or the main window when it names none.
    /// </summary>
    public const string Focus = "focus";
    /// <summary>
    /// A detached window see-through while it's dragged over a place it would land (the page sees there), so that place
    /// shows under it.
    /// </summary>
    public const string Fade = "fade";
    /// <summary>A detached window solid again.</summary>
    public const string Solid = "solid";
    /// <summary>A detached window kept above every other window (its title bar's pin), and no longer.</summary>
    public const string OnTop = "onTop";
    public const string NotOnTop = "notOnTop";
    /// <summary>
    /// The page opened one of its windows, named as the message says (macOS: WebKit doesn't tell the host the name
    /// window.open gave it).
    /// </summary>
    public const string Opened = "opened";
    /// <summary>
    /// A detached window taller by the message's By, staying on its screen (WindowGrowth): what it shows was made
    /// taller than it has room for (the Schedules window's command box).
    /// </summary>
    public const string Grow = "grow";
    /// <summary>
    /// macOS: the main window's traffic lights go while its page's title bar is hidden, and come back with it, at the
    /// message's X and Y in the bar that floats over the page, or with neither, at the title bar's start.
    /// </summary>
    public const string HideLights = "hideLights";
    public const string ShowLights = "showLights";
}

/// <summary>
/// The page's own windows (js/windows.js): window.open names them with this prefix, and the hosts give a window of its
/// own (DetachedWindow on Windows, DetachedWindows on Linux) only to a window.open so named.
/// </summary>
internal static class DetachedWindowNames
{
    public const string NamePrefix = "termilly-";
    /// <summary>The one a menu too tall for its window opens in, past that window's edges (js/menuwindow.js; Windows).</summary>
    public const string Menus = "termilly-menus";
}

/// <summary>
/// A screen without its taskbar, as a page on it sees it: where it starts from the page's top left corner, and its size,
/// in the page's pixels.
/// </summary>
internal sealed record ScreenRoom(double X, double Y, double W, double H);

/// <summary>A menu's place in the menus' window and its corners' radius, in the page's pixels.</summary>
internal sealed record MenuArea(double X = 0, double Y = 0, double W = 0, double H = 0, double Radius = 0);

/// <summary>The page's answer when the host asks whether it may quit (QuitGate): quit, stay, or it's asking the user.</summary>
internal static class QuitAnswers
{
    public const string Quit = "quit";
    public const string Stay = "stay";
    public const string Asking = "asking";
}

/// <summary>The edge or corner a resize drags (the "window" message's edge): compass points.</summary>
internal static class ResizeEdges
{
    public const string North = "n";
    public const string South = "s";
    public const string East = "e";
    public const string West = "w";
    public const string NorthWest = "nw";
    public const string NorthEast = "ne";
    public const string SouthWest = "sw";
    public const string SouthEast = "se";
}

internal static partial class FromPage
{
    /// <param name="Action">One of <see cref="WindowActions"/>.</param>
    /// <param name="Edge">For a resize, which edge or corner is dragged (one of <see cref="ResizeEdges"/>).</param>
    /// <param name="Name">
    /// A detached window's name (window.open's target, js/windows.js): the action is that window's (its title bar is the
    /// page's), not the main window's.
    /// </param>
    /// <param name="By">For a grow, how much taller, in the page's pixels.</param>
    /// <param name="X">For showLights, where the first light starts from the window's left, in the page's pixels.</param>
    /// <param name="Y">For showLights, where the lights' middle is from the window's top.</param>
    internal sealed record Window(string? Action = null, string? Edge = null, string? Name = null, double? By = null, double? X = null, double? Y = null) : IPageMessage
    {
        public static string Type => "window";
    }

    /// <summary>
    /// A picture of the page as it is now, for the outline of a terminal dragged out into a window of its own (it shows
    /// the terminal, js/panes.js). Answered with <see cref="ToPage.WindowCaptured"/>.
    /// </summary>
    internal sealed record WindowCapture(string? RequestId = null) : IPageMessage
    {
        public static string Type => "window:capture";
    }

    /// <summary>
    /// A terminal dragged by its title bar: its picture, see-through, follows the pointer, in the main window and past
    /// it, until the page takes it away (a message with no picture). Where it's let go outside the main window, its
    /// window opens where the picture is (js/panes.js).
    /// </summary>
    /// <param name="Image">The terminal's picture (a JPEG, base64); none takes it away.</param>
    /// <param name="X">Where the pointer holds it, from its left edge, in the page's pixels.</param>
    /// <param name="Y">Where the pointer holds it, from its top edge.</param>
    /// <param name="Width">Its size, in the page's pixels.</param>
    /// <param name="Height">Its size, in the page's pixels.</param>
    internal sealed record DragPicture(string? Image = null, double X = 0, double Y = 0, double Width = 0, double Height = 0) : IPageMessage
    {
        public static string Type => "window:dragPicture";
    }

    /// <summary>
    /// A menu is about to open in the menus' window (js/menuwindow.js): over the window named so (none: the main one).
    /// Answered with <see cref="ToPage.MenuRoom"/>.
    /// </summary>
    internal sealed record MenuRoomAsk(string? RequestId = null, string? Over = null) : IPageMessage
    {
        public static string Type => "menu:room";
    }

    /// <summary>What shows of the menus' window: the menus in it, and nothing around them. The first shows the window.</summary>
    internal sealed record MenuShape(IReadOnlyList<MenuArea>? Areas = null) : IPageMessage
    {
        public static string Type => "menu:shape";
    }

    /// <summary>The menus in their window closed: it goes, and the window it was over has the keys again.</summary>
    internal sealed record MenuHide : IPageMessage
    {
        public static string Type => "menu:hide";
    }

    /// <summary>The page is up: its first terminal is on screen.</summary>
    internal sealed record Ready : IPageMessage
    {
        public static string Type => "ready";
    }

    /// <summary>An error in the page, for the host's log (Linux: WebKitGTK has no remote DevTools).</summary>
    internal sealed record PageError(string? Message = null, string? Where = null) : IPageMessage
    {
        public static string Type => "page:error";
    }

    /// <summary>A step of the page's start (its scripts loaded, an agent's session back), for startup.log.</summary>
    internal sealed record StartupStep(string? Step = null) : IPageMessage
    {
        public static string Type => "startup:step";
    }

    /// <summary>Whether Termilly may quit (<see cref="QuitAnswers"/>), after the host asked with quit:ask.</summary>
    internal sealed record QuitAnswer(string? Answer = null) : IPageMessage
    {
        public static string Type => "quit:answer";
    }

    /// <summary>A desktop notification about a terminal. Silent: without the system's own sound (its terminal allows everything).</summary>
    internal sealed record Notify(string Id = "", string? Title = null, string? Body = null, bool Silent = false) : IPageMessage
    {
        public static string Type => "notify";
    }

    internal sealed record NotifyWithdraw(string Id = "") : IPageMessage
    {
        public static string Type => "notify:withdraw";
    }

    /// <summary>How many terminals need the user, for the taskbar or dock.</summary>
    internal sealed record Badge(int Count = 0) : IPageMessage
    {
        public static string Type => "badge";
    }

    internal sealed record OpenUrl(string? Url = null) : IPageMessage
    {
        public static string Type => "open:url";
    }

    /// <summary>A file or folder to show in the file manager.</summary>
    internal sealed record OpenPath(string? Path = null) : IPageMessage
    {
        public static string Type => "open:path";
    }

    /// <summary>A web page on this machine (an .html file) to open in the default browser.</summary>
    internal sealed record OpenPage(string? Path = null) : IPageMessage
    {
        public static string Type => "open:page";
    }

    internal sealed record DataDirOpen : IPageMessage
    {
        public static string Type => "dataDir:open";
    }

    /// <summary>A folder picker; Window names the page's window it's over (a detached one), none the main window.</summary>
    internal sealed record PickFolder(string? RequestId = null, string? Initial = null, string? Window = null) : IPageMessage
    {
        public static string Type => "dialog:pickFolder";
    }

    /// <summary>A picker for any files, starting in a folder; Window as for <see cref="PickFolder"/>.</summary>
    internal sealed record PickFiles(string? RequestId = null, string? Initial = null, string? Window = null) : IPageMessage
    {
        public static string Type => "dialog:pickFiles";
    }

    internal sealed record MemoryMeasure : IPageMessage
    {
        public static string Type => "memory:measure";
    }
}

internal static partial class ToPage
{
    /// <summary>
    /// The window's state: maximized (the title bar's button), minimized, and whether it's the active window. A
    /// minimized WebView can still report document.hasFocus(), so notifications go by this instead (js/store.js isInView).
    /// </summary>
    internal sealed record WindowState(bool Maximized, bool Minimized, bool Active) : IHostMessage
    {
        public static string Type => "windowState";
    }

    /// <summary>
    /// A detached window (<see cref="Name"/>) moved by its title bar: where the pointer is over the main window's page
    /// (X and Y in its pixels; null when it isn't over it), and whether the window was just let go there. The page shows
    /// where a terminal would land, and puts it there when it's let go (js/panes.js).
    /// </summary>
    internal sealed record WindowDragged(string Name, double? X, double? Y, bool Dropped) : IHostMessage
    {
        public static string Type => "window:dragged";
    }

    /// <summary>
    /// A detached window (<see cref="Name"/>) moved or resized, not maximized or minimized: its page's place on the screen
    /// and size, in the page's pixels (as window.open takes them), so it opens there again (js/windows.js).
    /// </summary>
    internal sealed record WindowPlaced(string Name, double X, double Y, double W, double H) : IHostMessage
    {
        public static string Type => "window:placed";
    }

    /// <summary>The menus' window is ready at <paramref name="Room"/>; none where the system has no such window.</summary>
    internal sealed record MenuRoom(string? RequestId, ScreenRoom? Room) : IHostMessage
    {
        public static string Type => "menu:room";
    }

    /// <summary>The page's picture (a JPEG, base64, at the screen's pixels); null where the system can't take one.</summary>
    internal sealed record WindowCaptured(string? RequestId, string? Image) : IHostMessage
    {
        public static string Type => "window:captured";
    }

    /// <summary>A notification was clicked: that terminal comes forward.</summary>
    internal sealed record FocusTerminal(string Id) : IHostMessage
    {
        public static string Type => "focusTerminal";
    }

    /// <summary>The user wants to quit: may Termilly, or is something still running that the page should ask about?</summary>
    internal sealed record QuitAsk : IHostMessage
    {
        public static string Type => "quit:ask";
    }

    /// <summary>The jump hotkey: the next terminal that needs the user.</summary>
    internal sealed record AgentsNext : IHostMessage
    {
        public static string Type => "agents:next";
    }

    /// <summary>Another program has this global shortcut.</summary>
    internal sealed record HotkeyTaken(string Chord) : IHostMessage
    {
        public static string Type => "hotkey:taken";
    }

    internal sealed record FolderPicked(string? RequestId, string? Path) : IHostMessage
    {
        public static string Type => "folderPicked";
    }

    /// <summary>The files picked for <see cref="FromPage.PickFiles"/>; none when cancelled.</summary>
    internal sealed record FilesPicked(string? RequestId, IReadOnlyList<string> Paths) : IHostMessage
    {
        public static string Type => "filesPicked";
    }

    /// <summary>The window is closing: the page sends a last snapshot of its terminals.</summary>
    internal sealed record SnapshotRequest : IHostMessage
    {
        public static string Type => "snapshot:request";
    }

    /// <summary>Memory in use, in bytes: each terminal's processes, the app and its browser engine.</summary>
    internal sealed record Memory(IReadOnlyDictionary<string, long> Sessions, long App, long WebView) : IHostMessage
    {
        public static string Type => "memory";
    }
}
