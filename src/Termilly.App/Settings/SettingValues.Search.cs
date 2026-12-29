namespace Termilly.Desktop;

/// <summary>How the search window lists what it finds (js/searchgroups.js).</summary>
internal static partial class SettingValues
{
    /// <summary>
    /// What the search window's results are put under: their workspace, their status (open, recently closed), the agent
    /// or shell, the day, or nothing.
    /// </summary>
    public static class SearchGroups
    {
        public const string Workspace = "workspace";
        public const string Status = "status";
        public const string Agent = "agent";
        public const string Day = "day";
        public const string None = "none";
        public const string Default = Workspace;
        public static readonly IReadOnlyList<string> All = [Workspace, Status, Agent, Day, None];
    }
}
