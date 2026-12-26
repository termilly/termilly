namespace Termilly.Desktop;

/// <summary>How the title bar shows (js/titlebarhover.js).</summary>
internal static partial class SettingValues
{
    /// <summary>
    /// How a hidden title bar shows (js/titlebarhover.js): a floating bar in the middle, the whole title bar over the
    /// terminals, or a bar under Termilly's logo in the sidebar (js/titlebaricon.js).
    /// </summary>
    public static class ToolbarStyle
    {
        public const string Floating = "floating";
        public const string Full = "full";
        public const string Icon = "icon";
        public const string Default = Floating;
        public static readonly IReadOnlyList<string> All = [Floating, Full, Icon];
    }
}
