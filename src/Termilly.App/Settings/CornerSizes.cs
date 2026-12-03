namespace Termilly.Desktop;

/// <summary>
/// Corners the host draws itself (macOS windows, Windows' update screen) at the roundness Settings › Appearance ›
/// Layout › Corner radius asks for, as the page's are (css/base.css --corners).
/// </summary>
internal static class CornerSizes
{
    /// <summary>The setting's percent that draws corners as they are.</summary>
    private const double AsDrawn = 100;

    /// <summary>A corner drawn <paramref name="drawn"/> big, at <paramref name="percent"/> of its roundness.</summary>
    public static double Scaled(double drawn, int percent) =>
        drawn * Math.Clamp(percent, SettingValues.CornerRadius.Min, SettingValues.CornerRadius.Max) / AsDrawn;
}
