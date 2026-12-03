namespace Termilly.Desktop;

/// <summary>A window's top and height on its screen, counted from the top down, in the screen's units.</summary>
internal readonly record struct VerticalSpan(double Top, double Height);

/// <summary>
/// A window of the page's own grown taller for what it shows (<see cref="Messaging.WindowActions.Grow"/>): the
/// Schedules window when its command box is made taller than the window has room for.
/// </summary>
internal static class WindowGrowth
{
    /// <summary>
    /// The window <paramref name="by"/> taller, its top where it was. It grows no taller than the screen's work area,
    /// and where its bottom would pass the area's, it moves up as far as it must. One already as tall as the area, or
    /// asked for nothing more, stays as it is.
    /// </summary>
    public static VerticalSpan Taller(VerticalSpan window, double by, VerticalSpan area)
    {
        if (by <= 0 || window.Height >= area.Height)
        {
            return window;
        }
        var height = Math.Min(window.Height + by, area.Height);
        var top = Math.Clamp(window.Top, area.Top, area.Top + area.Height - height);
        return new VerticalSpan(top, height);
    }
}
