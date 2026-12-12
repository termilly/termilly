namespace Termilly.Desktop;

/// <summary>How much of an agent shows in its terminal, and how (js/agentview.js).</summary>
internal static partial class SettingValues
{
    /// <summary>
    /// How much of an agent's terminal shows (js/agentview.js): the prompts and final answers, every step with what it
    /// printed or changed, the lines the user picked (ViewPicks), or the agent's own screen. The default is what new
    /// terminals open in.
    /// </summary>
    public static class AgentView
    {
        public const string Minimal = "minimal";
        public const string Detailed = "detailed";
        /// <summary>The kinds of line picked in Settings › Appearance › Agents.</summary>
        public const string Custom = "custom";
        public const string Full = "full";
        public const string Default = Detailed;
        public static readonly IReadOnlyList<string> All = [Minimal, Detailed, Custom, Full];
    }

    /// <summary>What the Custom view shows under a step, of what it printed or changed (js/compactsteps.js).</summary>
    public static class ViewUnder
    {
        public const string None = "none";
        /// <summary>Only why a command failed.</summary>
        public const string Failed = "failed";
        public const string Everything = "all";
        public const string Default = Failed;
        public static readonly IReadOnlyList<string> All = [None, Failed, Everything];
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

    /// <summary>
    /// What shows beside "is working" in the Termilly view (css/agentworking.css): a pulsing dot, Termilly's T: with its
    /// colon blinking, or with a dot going round it.
    /// </summary>
    public static class AgentWorking
    {
        public const string Dot = "dot";
        public const string Blink = "blink";
        public const string Orbit = "orbit";
        public const string Default = Dot;
        public static readonly IReadOnlyList<string> All = [Dot, Blink, Orbit];
    }

    /// <summary>Where a new agent works: in the folder its terminal opened in, or in a git worktree of its own, made at its first prompt (js/worksin.js).</summary>
    public static class AgentWorkIn
    {
        public const string Folder = "folder";
        public const string Worktree = "worktree";
        public const string Default = Folder;
        public static readonly IReadOnlyList<string> All = [Folder, Worktree];
    }

    /// <summary>How the branch of an agent's worktree is named: Task is where the first prompt's words go (js/worksinrules.js).</summary>
    public static class AgentBranchNames
    {
        public const string Task = "{task}";
        public const string Default = "agent/{task}";
    }

    /// <summary>How many worktrees agents may work in at once before no new one is made (js/worksin.js); 0: no limit.</summary>
    public static class AgentWorktreeLimit
    {
        public const int Default = 6;
        public static readonly IReadOnlyList<int> All = [0, 2, 4, Default, 8, 12];
    }
}
