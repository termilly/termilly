using System.Runtime.Versioning;
using Termilly.Desktop;
using Termilly.Desktop.Services;
using static Termilly.Linux.MacObjC;

namespace Termilly.Linux;

/// <summary>
/// macOS windows' own rounded corners (MacWindows' windows: the main one and the page's): see-through, their content
/// clipped to the rounded shape and their shadow following it, at Settings › Appearance › Layout › Corner radius as
/// the page's corners are; square while maximized.
/// </summary>
[SupportedOSPlatform("macos")]
internal static class MacCorners
{
    /// <summary>The corners' radius as drawn, in points: app.css's --radius.</summary>
    private const double Drawn = 10;

    /// <summary>Settings' Corner radius, in percent of <see cref="Drawn"/>.</summary>
    private static volatile int _percent = SettingValues.CornerRadius.Default;

    /// <summary>Settings' Corner radius from the start, and as it changes.</summary>
    public static void Follow(ISettingsStore settings)
    {
        Set(settings.Current.Interface.CornerRadius);
        settings.Saved += _ => Set(settings.Current.Interface.CornerRadius);
    }

    /// <summary>
    /// Settings' Corner radius changed (any thread): every window that isn't maximized at it, now (on the main thread,
    /// once MacWindows has the windows) and as more open.
    /// </summary>
    private static void Set(int percent)
    {
        _percent = percent;
        MacWindows.OnMain(() =>
        {
            foreach (var (window, _) in MacWindows.All)
            {
                if (window != IntPtr.Zero && !MacWindows.IsMaximized(window))
                {
                    Round(window, true);
                }
            }
        });
    }

    /// <summary>
    /// The window's corners round (or square, maximized): it's see-through, its content clipped to the rounded shape,
    /// and its shadow follows that shape.
    /// </summary>
    public static void Round(IntPtr window, bool round)
    {
        var content = Send(window, Cocoa.ContentView);
        Send(content, "setWantsLayer:", true);
        var layer = Send(content, "layer");
        Send(layer, "setCornerRadius:", round ? CornerSizes.Scaled(Drawn, _percent) : 0);
        Send(layer, "setMasksToBounds:", true);
        Send(window, "setOpaque:", false);
        Send(window, "setBackgroundColor:", Send(Class("NSColor"), "clearColor"));
        Send(window, "setHasShadow:", true);
        Send(window, "invalidateShadow");
    }
}
