namespace Termilly.Desktop;

/// <summary>How each font's text looks: its brightness and its weight.</summary>
internal static partial class SettingValues
{
    /// <summary>
    /// How bright a font's text is (Settings › Appearance › Text), for the terminals, the agents and the app each: steps
    /// dimmer or brighter than the theme's own colour (js/textbrightness.js), in tenths so its slider moves softly.
    /// </summary>
    public static class TextBrightness
    {
        public const int Default = 0;
        public const int Min = -3;
        public const int Max = 3;
        public const int StepsPerLevel = 10;

        /// <summary>A brightness as it's kept: within the range, to a slider step.</summary>
        public static double Allowed(double level) => Math.Clamp(Math.Round(level * StepsPerLevel) / StepsPerLevel, Min, Max);
    }

    /// <summary>
    /// How heavy a font's text is (Settings › Appearance › Text), for the terminals, the agents and the app each: font
    /// weights lighter or bolder than normal (js/textweight.js).
    /// </summary>
    public static class TextWeight
    {
        public const int Default = 0;
        public const int Min = -2;
        public const int Max = 3;

        /// <summary>A weight as it's kept: within the range.</summary>
        public static int Allowed(int level) => Math.Clamp(level, Min, Max);
    }
}
