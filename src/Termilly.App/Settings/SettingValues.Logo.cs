namespace Termilly.Desktop;

/// <summary>The title bar logo's trial setting (Settings › Appearance › Layout): kept apart so each file stays short.</summary>
internal static partial class SettingValues
{
    /// <summary>
    /// The colours of the title bar's logo (js/titlebarlogo.js, css/titlebar.css): as it's drawn, or two of the theme's,
    /// the first filling its square, the second drawing its letters. A trial until one is picked; the rest then go.
    /// </summary>
    public static class LogoColors
    {
        /// <summary>The logo's own colours: white letters on a near-black square.</summary>
        public const string Original = "original";
        public const string Accent = "accent";
        public const string Text = "text";
        public const string Muted = "muted";
        public const string RaisedAccent = "raised-accent";
        public const string RaisedText = "raised-text";
        public const string Default = Original;
        public static readonly IReadOnlyList<string> All = [Original, Accent, Text, Muted, RaisedAccent, RaisedText];
    }
}
