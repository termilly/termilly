namespace Termilly.Desktop;

/// <summary>How much of an agent shows in its terminal, and how (js/agentview.js).</summary>
internal static partial class SettingValues
{
    /// <summary>
    /// How much of an agent's terminal shows (js/agentview.js): the prompts and final answers, a line per step as well, what
    /// each step printed or changed too, or the agent's own screen. The default is what new terminals open in.
    /// </summary>
    public static class AgentView
    {
        public const string Minimal = "minimal";
        public const string Compact = "compact";
        public const string Detailed = "detailed";
        public const string Full = "full";
        public const string Default = Detailed;
        public static readonly IReadOnlyList<string> All = [Minimal, Compact, Detailed, Full];
    }

    /// <summary>How the Termilly view draws an agent's steps (css/agentview.css): all but the agent's own screen.</summary>
    public static class AgentStyle
    {
        public const string Margin = "margin";
        public const string Thread = "thread";
        public const string Chapters = "chapters";
        public const string Terminals = "terminals";
        public const string Default = Margin;
        public static readonly IReadOnlyList<string> All = [Margin, Thread, Chapters, Terminals];
    }
}
