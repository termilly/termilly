namespace Termilly.Desktop;

/// <summary>The workspaces' settings (Settings › Appearance › Layout): kept apart so each file stays short.</summary>
internal static partial class SettingValues
{
    /// <summary>How going to another workspace moves (js/workspaceswitch.js, css/panes.css), while it's animated.</summary>
    public static class WorkspaceTransition
    {
        /// <summary>From where it is in the list, below or above.</summary>
        public const string Slide = "slide";
        /// <summary>The same from the side: the right for one further down, the left for one further up.</summary>
        public const string Sideways = "sideways";
        /// <summary>The new one grows into place over the one left.</summary>
        public const string Zoom = "zoom";
        /// <summary>Nothing moves: one fades in over the other.</summary>
        public const string Fade = "fade";
        public const string Default = Slide;
        public static readonly IReadOnlyList<string> All = [Slide, Sideways, Zoom, Fade];
    }
}
