namespace Termilly.Desktop;

/// <summary>Where the switch between Tiles and Focus is (js/viewswitch.js), and how wide a chat is in Focus (js/focuschat.js).</summary>
internal static partial class SettingValues
{
    /// <summary>
    /// The places of the Tiles / Focus switch (js/viewswitch.js): with New terminal and the splits, at the title bar's
    /// left end, in the Workspaces bar, on the open workspace's row, or in the window's status bar.
    /// </summary>
    public static class ViewSwitchPlace
    {
        public const string Toolbar = "toolbar";
        public const string Title = "title";
        public const string Sidebar = "sidebar";
        public const string Workspace = "workspace";
        public const string Status = "status";
        public const string Default = Toolbar;
        public static readonly IReadOnlyList<string> All = [Toolbar, Title, Sidebar, Workspace, Status];
    }

    /// <summary>How wide a chat is in Focus, in the middle of the window (js/focuschatrules.js has the widths).</summary>
    public static class FocusChatWidth
    {
        public const string Narrow = "narrow";
        public const string Normal = "normal";
        public const string Wide = "wide";
        public const string Default = Normal;
        public static readonly IReadOnlyList<string> All = [Narrow, Normal, Wide];
    }
}
