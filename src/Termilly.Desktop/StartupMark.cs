using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace Termilly.Desktop;

/// <summary>
/// The mark on a start-up screen (the main window's, and the update window's before it): drawn at the display's
/// scale, and the screen under it dragging its window.
/// </summary>
internal static class StartupMark
{
    /// <summary>The mark's size at 100%, and pre-rendered at each display scale from 100% to 200%.</summary>
    private const int Size = 48;
    private static readonly int[] Sizes = [48, 60, 72, 84, 96];

    /// <summary>
    /// Shows the mark in <paramref name="mark"/> at the display's scale (and again when <paramref name="window"/>
    /// moves to another), and lets <paramref name="screen"/> drag the window.
    /// </summary>
    public static void ShowIn(Window window, UIElement screen, Image mark)
    {
        Show(mark, VisualTreeHelper.GetDpi(window).DpiScaleX);
        window.DpiChanged += (_, e) => Show(mark, e.NewDpi.DpiScaleX);
        screen.MouseLeftButtonDown += (_, _) => window.DragMove();
    }

    /// <summary>
    /// Uses the mark pre-rendered at this display's pixel size, shown 1:1 so it stays sharp. Scales without an exact
    /// image fall back to the next size up, scaled down smoothly.
    /// </summary>
    private static void Show(Image mark, double dpiScale)
    {
        var wanted = (int)Math.Round(Size * dpiScale);
        var size = Sizes.FirstOrDefault(s => s >= wanted, Sizes[^1]);
        mark.Source = new BitmapImage(new Uri($"pack://application:,,,/Assets/loader/mark-{size}.png"));
        RenderOptions.SetBitmapScalingMode(mark, size == wanted ? BitmapScalingMode.NearestNeighbor : BitmapScalingMode.HighQuality);
    }
}
