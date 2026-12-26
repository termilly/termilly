using System.Runtime.Versioning;
using static Termilly.Linux.MacObjC;

namespace Termilly.Linux;

/// <summary>
/// A macOS window frame for Termilly's windows: a titled window whose title bar is see-through and lies over the page,
/// so the page's own title bar stays where it is and the system's traffic lights sit in it. That brings what Mac users
/// expect from the green button (full screen in a Space of its own, Option-click to zoom, the tiling menu), the
/// system's shadow, corners and edges. The lights are moved to the middle of the page's title bar, whose height
/// follows the app's zoom, each time macOS lays them out again. Closing (the red light, Close in the menu) is the
/// page's Close (asking first while something runs), never the system's own. Everything here runs on the main thread.
/// </summary>
[SupportedOSPlatform("macos")]
internal static class MacTitleBar
{
    /// <summary>NSWindowStyleMask: titled, closable, miniaturizable, resizable, and content under the title bar.</summary>
    private const nuint TitledStyle = 1 | 2 | 4 | 8 | (1 << 15);
    /// <summary>NSWindowStyleMaskFullScreen: the window is in full screen (the system shows its lights itself then).</summary>
    private const nuint FullScreenStyle = 1 << 14;
    /// <summary>NSWindowCollectionBehaviorFullScreenPrimary: the green button takes the window to full screen.</summary>
    private const nuint FullScreenPrimary = 1 << 7;
    /// <summary>NSWindowTitleHidden.</summary>
    private const nint TitleHidden = 1;
    /// <summary>NSWindowButton: close, miniaturize, zoom, in the order they stand.</summary>
    private static readonly nint[] Lights = [0, 1, 2];
    private const nint CloseLight = 0;

    /// <summary>Where the first light starts from the window's left, and from one light's start to the next, in points.</summary>
    private const double LightsLeft = 19;
    private const double LightsStep = 20;

    /// <summary>The page's title bar heights, in page pixels: the main window's (titlebar.css) and a detached window's header.</summary>
    public const double MainTitleBarHeight = 42;
    public const double DetachedTitleBarHeight = 30;

    /// <summary>The page's Close button (unseen, behind the system's lights), clicked when the window is asked to close.</summary>
    private const string ClickClose = "document.querySelector('.mac-lights [data-window=\"close\"]')?.click()";

    private const string LayoutSelector = "termillyLayOutLights:";
    private const string MovedSelector = "termillyLightsMoved:";
    private const string PlaceSelector = "termillyPlaceLights:";
    /// <summary>
    /// Posted when the lights or the bar holding them move. macOS lays the title bar out again on its own (just after a
    /// window first shows, for one) and tells no window notification, so this is how the lights are put back.
    /// </summary>
    private const string ViewMoved = "NSViewFrameDidChangeNotification";
    private const string ShouldCloseSelector = "windowShouldClose:";
    /// <summary>The notifications after which macOS may have put the lights back where it keeps them, or the window moved.</summary>
    private static readonly string[] LayoutNotifications =
    [
        "NSWindowDidResizeNotification", "NSWindowDidMoveNotification", "NSWindowDidEnterFullScreenNotification", "NSWindowDidExitFullScreenNotification",
        "NSWindowDidBecomeKeyNotification", "NSWindowDidResignKeyNotification",
    ];

    private delegate void WithSender(IntPtr self, IntPtr selector, IntPtr sender);
    // Kept alive as long as the app runs: AppKit calls them.
    private static readonly WithSender OnLayout = LaidOut;
    private static readonly WithSender OnMoved = Moved;
    private static readonly WithSender OnPlace = Place;
    private static readonly ShouldClose OnShouldClose = ClosingAsked;

    /// <summary>windowShouldClose:'s shape: answers a BOOL.</summary>
    private delegate byte ShouldClose(IntPtr self, IntPtr selector, IntPtr window);

    /// <summary>Each framed window, its web view and how tall its page's title bar is (page pixels).</summary>
    private static readonly Dictionary<IntPtr, (IntPtr View, double TitleBarHeight)> Framed = [];
    /// <summary>The object that hears the notifications (Photino's UI delegate, given the method), and the detached windows' delegate.</summary>
    private static IntPtr _target;
    private static Func<double> _zoom = () => 1;

    /// <summary>A framed window's place or full screen changed (it was zoomed, tiled, entered or left full screen).</summary>
    public static Action<IntPtr>? Changed { get; set; }

    /// <summary>
    /// Gives <paramref name="target"/> (Photino's UI delegate, which lives as long as the app) the methods the windows'
    /// notifications call; <paramref name="zoom"/> is the app's zoom now (1 is as designed).
    /// </summary>
    public static void Hook(IntPtr target, Func<double> zoom)
    {
        _target = target;
        _zoom = zoom;
        var cls = ClassOf(target);
        AddMethod(cls, LayoutSelector, OnLayout, VoidWithObject);
        AddMethod(cls, MovedSelector, OnMoved, VoidWithObject);
        AddMethod(cls, PlaceSelector, OnPlace, VoidWithObject);
    }

    /// <summary>The window gets the frame, its lights in the middle of a page title bar <paramref name="titleBarHeight"/> tall.</summary>
    public static void Frame(IntPtr window, IntPtr view, double titleBarHeight)
    {
        if (window == IntPtr.Zero || _target == IntPtr.Zero)
        {
            return;
        }
        Send(window, "setStyleMask:", (IntPtr)(nint)((nuint)Send(window, Cocoa.StyleMask) | TitledStyle));
        Send(window, "setTitlebarAppearsTransparent:", true);
        Send(window, "setTitleVisibility:", (IntPtr)TitleHidden);
        Send(window, "setCollectionBehavior:", (IntPtr)(nint)((nuint)Send(window, "collectionBehavior") | FullScreenPrimary));
        // Asked to close (the red light, performClose:), the window asks its delegate first: Photino's for the main
        // window, the UI delegate for the page's own windows (which have none).
        var windowDelegate = Send(window, Cocoa.Delegate);
        if (windowDelegate == IntPtr.Zero)
        {
            windowDelegate = _target;
            Send(window, "setDelegate:", windowDelegate);
        }
        AddMethod(ClassOf(windowDelegate), ShouldCloseSelector, OnShouldClose, BoolWithObject);
        Framed[window] = (view, titleBarHeight);
        var center = Notifications;
        foreach (var name in LayoutNotifications)
        {
            Send(center, Cocoa.AddObserver, _target, Sel(LayoutSelector), NsString(name), window);
        }
        foreach (var moving in LightViews(window))
        {
            Send(moving, "setPostsFrameChangedNotifications:", true);
            Send(center, Cocoa.AddObserver, _target, Sel(MovedSelector), NsString(ViewMoved), moving);
        }
        LayOut(window);
    }

    /// <summary>The close light and the bar the lights are in: what macOS moves when it lays the title bar out.</summary>
    private static IntPtr[] LightViews(IntPtr window)
    {
        var close = Send(window, Cocoa.StandardWindowButton, (IntPtr)CloseLight);
        var container = Send(Send(close, Cocoa.Superview), Cocoa.Superview);
        return [.. new[] { close, container }.Where(view => view != IntPtr.Zero)];
    }

    /// <summary>The window closed: it's forgotten, and no longer heard.</summary>
    public static void Forget(IntPtr window)
    {
        Moving.Remove(window);
        WithoutLights.Remove(window);
        Floating.Remove(window);
        if (Framed.Remove(window))
        {
            foreach (var observed in LightViews(window).Prepend(window))
            {
                Send(Notifications, "removeObserver:name:object:", _target, IntPtr.Zero, observed);
            }
        }
    }

    /// <summary>The app's zoom changed: the page's title bars are another height, so the lights move with them.</summary>
    public static void ZoomChanged()
    {
        foreach (var window in Framed.Keys)
        {
            LayOut(window);
        }
    }

    /// <summary>The corners' radius, in points: app.css's --radius.</summary>
    private const double CornerRadius = 10;

    /// <summary>
    /// The window's corners round (or square, maximized): it's see-through, its content clipped to the rounded shape,
    /// and its shadow follows that shape.
    /// </summary>
    public static void Round(IntPtr window, bool round)
    {
        var content = Send(window, Cocoa.ContentView);
        Send(content, "setWantsLayer:", true);
        var layer = Send(content, "layer");
        Send(layer, "setCornerRadius:", round ? CornerRadius : 0);
        Send(layer, "setMasksToBounds:", true);
        Send(window, "setOpaque:", false);
        Send(window, "setBackgroundColor:", Send(Class("NSColor"), "clearColor"));
        Send(window, "setHasShadow:", true);
        Send(window, "invalidateShadow");
    }

    public static bool IsFullScreen(IntPtr window) => window != IntPtr.Zero && ((nuint)Send(window, Cocoa.StyleMask) & FullScreenStyle) != 0;

    /// <summary>What System Settings › Desktop &amp; Dock says a title bar's double-click does.</summary>
    private const string DoubleClickAction = "AppleActionOnDoubleClick";
    private const string DoubleClickMinimizes = "Minimize";
    private const string DoubleClickDoesNothing = "None";

    /// <summary>
    /// The page's title bar was double-clicked: the window zooms (fills its screen but the Dock and the menu bar, or
    /// goes back), is minimized, or nothing, as System Settings says for every app.
    /// </summary>
    public static void DoubleClicked(IntPtr window)
    {
        switch (Text(Send(UserDefaults, "stringForKey:", NsString(DoubleClickAction))))
        {
            case DoubleClickMinimizes:
                Send(window, Cocoa.Miniaturize, IntPtr.Zero);
                break;
            case DoubleClickDoesNothing:
                break;
            default:
                Send(window, Cocoa.Zoom, IntPtr.Zero);
                break;
        }
    }

    /// <summary>The windows whose page hides its title bar now: their lights go with it.</summary>
    private static readonly HashSet<IntPtr> WithoutLights = [];

    /// <summary>Where a page's floating bar keeps its lights: the first one's left and their middle's height, in page pixels.</summary>
    internal readonly record struct LightsPlace(double Left, double Middle);

    /// <summary>The windows whose lights stand in a floating bar, not at their title bar's start.</summary>
    private static readonly Dictionary<IntPtr, LightsPlace> Floating = [];

    /// <summary>The page's title bar went off the screen (js/titlebarhover.js): the lights in it too.</summary>
    public static void HideLights(IntPtr window)
    {
        WithoutLights.Add(window);
        LayOut(window);
    }

    /// <summary>The lights are back: in the page's floating bar, or with no place, at its title bar's start.</summary>
    public static void ShowLights(IntPtr window, LightsPlace? place)
    {
        WithoutLights.Remove(window);
        if (place is { } floating)
        {
            Floating[window] = floating;
        }
        else
        {
            Floating.Remove(window);
        }
        LayOut(window);
    }

    /// <summary>The lights shown or not. In full screen always: the system's own bar holds them there.</summary>
    private static void DrawLights(IntPtr window)
    {
        if (!Framed.ContainsKey(window))
        {
            return;
        }
        var hidden = WithoutLights.Contains(window) && !IsFullScreen(window);
        foreach (var kind in Lights)
        {
            Send(Send(window, Cocoa.StandardWindowButton, (IntPtr)kind), "setHidden:", hidden);
        }
    }

    /// <summary>
    /// The lights in the middle of the page's title bar, from the left as the page leaves room for them (platform.css).
    /// Not in full screen: macOS shows them in the bar that slides down there.
    /// </summary>
    private static void LayOut(IntPtr window)
    {
        DrawLights(window);
        if (!Framed.TryGetValue(window, out var framed) || IsFullScreen(window))
        {
            return;
        }
        var close = Send(window, Cocoa.StandardWindowButton, (IntPtr)CloseLight);
        var container = Send(Send(close, Cocoa.Superview), Cocoa.Superview);
        if (container == IntPtr.Zero)
        {
            return;
        }
        _placing = true;
        try
        {
            SetFrames(window, container, framed.TitleBarHeight);
        }
        finally
        {
            _placing = false;
        }
    }

    private static void SetFrames(IntPtr window, IntPtr container, double titleBarHeight)
    {
        // The lights stand in the middle of their bar, which for a floating one goes down to them: near the window's
        // bottom (opened from the status bar) a bar from the top would lie over the whole window.
        var floats = Floating.TryGetValue(window, out var place);
        var height = Math.Round((floats ? Math.Min(place.Middle * 2, titleBarHeight) : titleBarHeight) * _zoom());
        var top = floats ? Math.Round(place.Middle * _zoom() - height / 2) : 0;
        var left = floats ? Math.Round(place.Left * _zoom()) : LightsLeft;
        var windowFrame = SendRect(window, Cocoa.Frame);
        var bar = SendRect(container, Cocoa.Frame);
        SetViewFrame(container, bar with { Y = windowFrame.Height - top - height, Height = height });
        foreach (var kind in Lights)
        {
            var light = Send(window, Cocoa.StandardWindowButton, (IntPtr)kind);
            var size = SendRect(light, Cocoa.Frame);
            SetViewFrame(light, size with { X = left + kind * LightsStep, Y = Math.Round((height - size.Height) / 2) });
        }
    }

    /// <summary>A notification about a framed window (its object): the lights where they belong, and whoever listens told.</summary>
    private static void LaidOut(IntPtr self, IntPtr selector, IntPtr notification)
    {
        var window = Send(notification, "object");
        LayOut(window);
        Changed?.Invoke(window);
    }

    /// <summary>True while the lights are being put in place, which moves the very views whose moves are heard.</summary>
    private static bool _placing;
    /// <summary>The windows whose lights go back in place once macOS has finished laying out their title bars.</summary>
    private static readonly HashSet<IntPtr> Moving = [];

    /// <summary>
    /// macOS moved the lights or their bar (the notification's object), in the middle of laying out the title bar: once
    /// it's done (the next turn of the main loop), they go back to the middle of the page's title bar.
    /// </summary>
    private static void Moved(IntPtr self, IntPtr selector, IntPtr notification)
    {
        var window = Send(Send(notification, "object"), "window");
        if (!_placing && Framed.ContainsKey(window) && Moving.Add(window))
        {
            Send(_target, "performSelectorOnMainThread:withObject:waitUntilDone:", Sel(PlaceSelector), window, IntPtr.Zero);
        }
    }

    private static void Place(IntPtr self, IntPtr selector, IntPtr window)
    {
        if (Moving.Remove(window))
        {
            LayOut(window);
        }
    }

    /// <summary>
    /// A framed window is asked to close: not by the system, but by the page's Close, as clicking it did before (it
    /// asks first while something runs, and closes the window itself).
    /// </summary>
    private static byte ClosingAsked(IntPtr self, IntPtr selector, IntPtr window)
    {
        if (!Framed.TryGetValue(window, out var framed))
        {
            return 1;
        }
        Console.Error.WriteLine("TEMP-DIAG windowShouldClose");
        Send(framed.View, "evaluateJavaScript:completionHandler:", NsString(ClickClose), IntPtr.Zero);
        return 0;
    }
}
