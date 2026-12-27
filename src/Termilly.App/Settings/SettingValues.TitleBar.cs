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

    /// <summary>
    /// What the logo opens it as (js/toolbarform.js): a bar under it, small tiles, a drawer under the Workspaces bar as
    /// wide as the sidebar, or a panel from the window's left edge.
    /// </summary>
    public static class ToolbarForm
    {
        public const string Bar = "bar";
        public const string Tiles = "tiles";
        public const string Drawer = "drawer";
        public const string Panel = "panel";
        public const string Default = Bar;
        public static readonly IReadOnlyList<string> All = [Bar, Tiles, Drawer, Panel];
    }

    /// <summary>
    /// The colours of the logo in the Workspaces bar, and of no other (js/titlebaricon.js, css/titlebarhover.css): as
    /// it's drawn, or two of the theme's, the first filling its square, the second its letters.
    /// </summary>
    public static class WorkspaceLogo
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
