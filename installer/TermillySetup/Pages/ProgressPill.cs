using System;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Shapes;
using Termilly.Setup.Engine;

namespace Termilly.Setup.Pages;

/// <summary>
/// The Install button turned into the install's progress: the step in the middle, the part done filled in the accent,
/// and the search window's running line (the app's .pal-searching) along its bottom while setup works.
/// </summary>
internal sealed class ProgressPill : Grid
{
    private const double PillHeight = 40;
    private const double Round = 20;
    private const double TextSize = 13.5;
    /// <summary>The running line: its height, its share of the width, and one run's time.</summary>
    private const double LineHeight = 2;
    private const double LineShare = 0.3;
    /// <summary>Where along the running line its accent is strongest: the middle, fading to both ends.</summary>
    private const double LinePeak = 0.5;
    private static readonly Duration LineRun = new(TimeSpan.FromSeconds(1.1));

    private readonly Rectangle _fill = new() { HorizontalAlignment = HorizontalAlignment.Left };
    private readonly Rectangle _line = new() { Height = LineHeight, VerticalAlignment = VerticalAlignment.Bottom, HorizontalAlignment = HorizontalAlignment.Left };
    private readonly TextBlock _text = new() { FontSize = TextSize, FontWeight = FontWeights.Medium, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
    private readonly TranslateTransform _lineAt = new();
    private double _fraction;

    public ProgressPill()
    {
        Height = PillHeight;
        SetResourceReference(BackgroundProperty, ThemeBrushes.Raised2);
        _fill.SetResourceReference(Shape.FillProperty, ThemeBrushes.AccentFill);
        _text.SetResourceReference(TextBlock.ForegroundProperty, ThemeBrushes.TextStrong);
        _line.RenderTransform = _lineAt;
        Children.Add(_fill);
        Children.Add(_line);
        Children.Add(_text);
        SizeChanged += (_, _) => Fit();
    }

    internal void Report(Progress p)
    {
        _text.Text = p.Text;
        _fraction = p.Fraction < 0 ? 0 : Math.Min(1, p.Fraction);
        _fill.Width = ActualWidth * _fraction;
    }

    /// <summary>Rounds the ends, sizes the fill and starts the running line for the width the pill got.</summary>
    private void Fit()
    {
        Clip = new RectangleGeometry(new Rect(RenderSize), Round, Round);
        _fill.Width = ActualWidth * _fraction;
        var lineWidth = ActualWidth * LineShare;
        _line.Width = lineWidth;
        var accent = (Color)((SolidColorBrush)FindResource(ThemeBrushes.Accent)).Color;
        _line.Fill = new LinearGradientBrush(new GradientStopCollection
        {
            new(Colors.Transparent, 0), new(accent, LinePeak), new(Colors.Transparent, 1),
        }, 0);
        _lineAt.BeginAnimation(TranslateTransform.XProperty, new DoubleAnimation(-lineWidth, ActualWidth, LineRun)
        {
            RepeatBehavior = RepeatBehavior.Forever, EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut },
        });
    }
}
