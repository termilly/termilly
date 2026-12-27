namespace Termilly.Desktop;

/// <summary>How things move on the page.</summary>
internal static partial class SettingValues
{
    /// <summary>How a closed terminal goes while the others take its room (js/terminalleaving.js).</summary>
    public static class TerminalClose
    {
        /// <summary>It's gone at once.</summary>
        public const string None = "none";
        /// <summary>As an old screen switched off: it collapses into a bright line, then a dot.</summary>
        public const string SwitchOff = "switchOff";
        /// <summary>It breaks up in blocks the size of a few characters.</summary>
        public const string Dissolve = "dissolve";
        public const string Default = None;
        public static readonly IReadOnlyList<string> All = [None, SwitchOff, Dissolve];
    }
}
