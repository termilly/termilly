namespace Termilly.Desktop;

/// <summary>The title bar logo's trial settings (Settings › Appearance › Layout): kept apart so each file stays short.</summary>
internal static partial class SettingValues
{
    /// <summary>
    /// Which theme colours draw the title bar's logo (js/titlebarlogo.js, css/titlebar.css): the first fills its square, the
    /// second draws its letters. A trial until one is picked; the rest then go.
    /// </summary>
    public static class LogoColors
    {
        public const string Accent = "accent";
        public const string Text = "text";
        public const string Muted = "muted";
        public const string RaisedAccent = "raised-accent";
        public const string RaisedText = "raised-text";
        public const string Default = Accent;
        public static readonly IReadOnlyList<string> All = [Accent, Text, Muted, RaisedAccent, RaisedText];
    }

    /// <summary>How much of the title bar logo's square its letters fill: Tight (as drawn) or Roomy. A trial, like LogoColors.</summary>
    public static class LogoLetters
    {
        public const string Tight = "tight";
        public const string Roomy = "roomy";
        public const string Default = Tight;
        public static readonly IReadOnlyList<string> All = [Tight, Roomy];
    }
}
