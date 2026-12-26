namespace Termilly.Desktop;

/// <summary>How the title bar shows (js/titlebarhover.js).</summary>
internal static partial class SettingValues
{
    /// <summary>
    /// How a hidden title bar shows (js/titlebarhover.js): a floating bar in the middle, or the whole title bar over the
    /// terminals.
    /// </summary>
    public static class ToolbarStyle
    {
        public const string Floating = "floating";
        public const string Full = "full";
        public const string Default = Floating;
        public static readonly IReadOnlyList<string> All = [Floating, Full];
    }
}
