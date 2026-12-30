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

    /// <summary>How the Chat view draws an agent's steps (css/agentview.css): all but the agent's own screen.</summary>
    public static class AgentStyle
    {
        public const string Margin = "margin";
        public const string Thread = "thread";
        public const string Chapters = "chapters";
        public const string Terminals = "terminals";
        public const string Default = Margin;
        public static readonly IReadOnlyList<string> All = [Margin, Thread, Chapters, Terminals];
    }

    /// <summary>How the Chat view draws the steps it shows (js/compactgroups.js).</summary>
    public static class StepGroups
    {
        /// <summary>The steps between the agent's words fold into a sentence.</summary>
        public const string Between = "between";
        /// <summary>A row per kind of step for each prompt.</summary>
        public const string Kinds = "kinds";
        /// <summary>One row for each prompt, with a count per kind of step.</summary>
        public const string Counts = "counts";
        public const string Default = Between;
        public static readonly IReadOnlyList<string> All = [Between, Kinds, Counts];
    }

    /// <summary>The steps of a code block in a reply (js/codesteps.js), and which it starts at.</summary>
    public static class CodeStep
    {
        /// <summary>Only its title bar.</summary>
        public const string Bar = "bar";
        public const string Card = "card";
        public const string Beside = "beside";
        public const string Default = Card;
        public static readonly IReadOnlyList<string> All = [Bar, Card, Beside];
    }

    /// <summary>The title bar of a collapsed code block (css/codeblocks.css).</summary>
    public static class CodeBar
    {
        /// <summary>As wide as the reply.</summary>
        public const string Wide = "wide";
        /// <summary>As wide as its title and buttons.</summary>
        public const string Short = "short";
        /// <summary>Without its frame, as a line of the reply.</summary>
        public const string Line = "line";
        public const string Default = Wide;
        public static readonly IReadOnlyList<string> All = [Wide, Short, Line];
    }

    /// <summary>
    /// The agent guides (js/guiderules.js): what Termilly tells the agents it starts, as text the user can edit, for this
    /// computer (AgentSettings.Guides) or one repository (RepoGuides, .termilly/guides/&lt;kind&gt;.md).
    /// </summary>
    public static class GuideKind
    {
        /// <summary>Every agent Termilly starts, before the others.</summary>
        public const string Every = "every";
        /// <summary>An agent on a branch of its own.</summary>
        public const string Worktree = "worktree";
        /// <summary>An agent another agent started on part of its job (start_worker).</summary>
        public const string Worker = "worker";
        /// <summary>An agent reviewing a worktree's branch: Review first, and a worker's branch before its report.</summary>
        public const string Reviewer = "reviewer";
        public static readonly IReadOnlyList<string> All = [Every, Worktree, Worker, Reviewer];
    }

    /// <summary>A guide's text, wherever it's kept.</summary>
    public static class GuideText
    {
        /// <summary>The longest guide kept: a few paragraphs, not a manual (each is sent with an agent's first prompt).</summary>
        public const int MaxLength = 8000;
    }

    /// <summary>Where a new agent works: in the folder its terminal opened in, or in a git worktree of its own, made at its first prompt (js/worksin.js).</summary>
    public static class AgentWorkIn
    {
        public const string Folder = "folder";
        public const string Worktree = "worktree";
        public const string Default = Folder;
        public static readonly IReadOnlyList<string> All = [Folder, Worktree];
    }

    /// <summary>
    /// What happens once a prompt went to a new agent in a worktree (js/nextprompt.js): the next one goes to the agent
    /// here again, to another new agent, or the new agent's chat opens.
    /// </summary>
    public static class AfterSending
    {
        public const string Stay = "stay";
        public const string Keep = "keep";
        public const string Go = "go";
        public const string Default = Stay;
        public static readonly IReadOnlyList<string> All = [Stay, Keep, Go];
    }

    /// <summary>
    /// Where the work of an agent in a worktree goes, the done card's ways (js/worktreedonerules.js): merged here, kept
    /// on for another round, a pull request, the branch pushed, a review first, or set aside for later.
    /// </summary>
    public static class FinishRoute
    {
        public const string Merge = "merge";
        public const string Keep = "keep";
        public const string PullRequest = "pr";
        public const string Push = "push";
        public const string Review = "review";
        public const string Aside = "aside";
        public static readonly IReadOnlyList<string> All = [Merge, Keep, PullRequest, Push, Review, Aside];
    }

    /// <summary>Which way the done card picks first: merge here, a pull request, or the one last used in the repository.</summary>
    public static class FinishSuggest
    {
        public const string Merge = FinishRoute.Merge;
        public const string PullRequest = FinishRoute.PullRequest;
        public const string Last = "last";
        public const string Default = Last;
        public static readonly IReadOnlyList<string> All = [Merge, PullRequest, Last];
    }

    /// <summary>How the done card merges a branch: a merge commit, squashed into one commit, or rebased on top.</summary>
    public static class MergeKind
    {
        public const string Merge = "merge";
        public const string Squash = "squash";
        public const string Rebase = "rebase";
        public const string Default = Merge;
        public static readonly IReadOnlyList<string> All = [Merge, Squash, Rebase];
    }

    /// <summary>What a merge from the done card leaves: the worktree, nothing (its terminal closes), or not even its branch.</summary>
    public static class AfterMerge
    {
        public const string Keep = "keep";
        public const string Remove = "remove";
        public const string RemoveBranch = "remove-branch";
        public const string Default = Keep;
        public static readonly IReadOnlyList<string> All = [Keep, Remove, RemoveBranch];
    }

    /// <summary>
    /// Whose chat the done card of a terminal started from another one is in: its parent's and its own, or one of them
    /// (js/worktreeasks.js chatsOf).
    /// </summary>
    public static class ChildCard
    {
        public const string Both = "both";
        public const string Parent = "parent";
        public const string Child = "child";
        public const string Default = Parent;
        public static readonly IReadOnlyList<string> All = [Both, Parent, Child];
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
