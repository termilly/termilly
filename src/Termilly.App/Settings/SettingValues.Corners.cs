namespace Termilly.Desktop;

/// <summary>The corners' trial setting (Settings › Appearance › Layout): kept apart so each file stays short.</summary>
internal static partial class SettingValues
{
    /// <summary>
    /// The shape of the app's corners (js/corners.js, css/corners.css): rounded as before, or cut at the top left and
    /// bottom right by the rounding's own size. A trial until one is picked; the rest then go.
    /// </summary>
    public static class Corners
    {
        public const string Rounded = "rounded";
        /// <summary>Every rounded corner is cut; circles and pills stay.</summary>
        public const string Cut = "cut";
        /// <summary>Surfaces (panels, dialogs, menus, cards) are cut; the controls in them stay rounded.</summary>
        public const string CutSurfaces = "cut-surfaces";
        /// <summary>Surfaces are cut; the controls in them are square.</summary>
        public const string CutSquare = "cut-square";
        public const string Default = Rounded;
        public static readonly IReadOnlyList<string> All = [Rounded, Cut, CutSurfaces, CutSquare];
    }
}
