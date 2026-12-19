using System.Windows;
using System.Windows.Media.Animation;

namespace Termilly.Desktop;

/// <summary>
/// The start-up screen's line (MainWindow.xaml's Loader): filled a step further as the start gets on
/// (<see cref="StartupLinePercent"/>), as js/startupline.js does on Linux and macOS.
/// </summary>
internal sealed class StartupLine(FrameworkElement track, FrameworkElement fill)
{
    private const double AllOfIt = 100;
    private static readonly TimeSpan StepTime = TimeSpan.FromMilliseconds(350);
    private int _percent;

    /// <summary>
    /// Fills the line to <paramref name="percent"/>, taking <paramref name="within"/> (a step's usual time when not
    /// given). It never goes back.
    /// </summary>
    public void Show(int percent, TimeSpan? within = null)
    {
        if (percent <= _percent)
        {
            return;
        }
        _percent = percent;
        var grow = new DoubleAnimation(track.Width * percent / AllOfIt, within ?? StepTime)
        {
            EasingFunction = new QuadraticEase { EasingMode = EasingMode.EaseOut },
        };
        fill.BeginAnimation(FrameworkElement.WidthProperty, grow);
    }
}
