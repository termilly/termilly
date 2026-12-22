using Termilly.Desktop.Teams;

namespace Termilly.Desktop.Messaging;

// Agent teams (js/teams*.js): teams, runs, and the members' terminals the page opens for the host (Features/Teams.cs).

/// <summary>What you do in a run, on its page or in the notification center.</summary>
internal static class TeamActions
{
    public const string Approve = "approve";
    /// <summary>A change to the plan, or a question about it, for the Orchestrator.</summary>
    public const string AboutPlan = "aboutPlan";
    /// <summary>What to do about tasks of the plan that change the same files (SharedChoices as the text; none: undo).</summary>
    public const string SharedFiles = "sharedFiles";
    /// <summary>Run the check on the starting branch again, after it failed there.</summary>
    public const string CheckAgain = "checkAgain";
    public const string Land = "land";
    /// <summary>Send an approved task back to its builder, with what should change as the text.</summary>
    public const string SendBack = "sendBack";
    /// <summary>Auto accept for this run on, and off again.</summary>
    public const string AutoAccept = "autoAccept";
    public const string NoAutoAccept = "noAutoAccept";
    /// <summary>Allow everything for this run on, and off again.</summary>
    public const string AllowEverything = "allowEverything";
    public const string NoAllowEverything = "noAllowEverything";
    /// <summary>Take the last task Auto accept took in back out of the team branch.</summary>
    public const string UndoAccept = "undoAccept";
    public const string Answer = "answer";
    public const string CloseGoal = "closeGoal";
    public const string Pause = "pause";
    public const string Unpause = "unpause";
    public const string CloseForNow = "closeForNow";
    public const string Resume = "resume";
    public const string Retry = "retry";
    /// <summary>Show or hide a member's terminal on the run's page.</summary>
    public const string Show = "show";
    /// <summary>List the run in a workspace (its id as the text).</summary>
    public const string MoveTo = "moveTo";
    /// <summary>Delete the run: its terminals close and it is forgotten; its branch and worktrees stay.</summary>
    public const string Delete = "delete";
    /// <summary>Abort while the plan is made or waits: the run, its team branch and its worktree go.</summary>
    public const string Abort = "abort";
    /// <summary>Finish the run from its summary, with what you picked (TeamAction.Finish).</summary>
    public const string Finish = "finish";
    public const string UndoMerge = "undoMerge";
    /// <summary>A finished run's page and row go.</summary>
    public const string CloseRun = "closeRun";
    /// <summary>Try again: a finish that failed before doing anything goes back to the summary's choices.</summary>
    public const string FinishAgain = "finishAgain";
    /// <summary>Resolve conflicts: your branch merged into the team branch in the team's folder, for the Git window to settle.</summary>
    public const string ResolveConflicts = "resolveConflicts";
    /// <summary>The Git window committed that merge: the check runs on it.</summary>
    public const string MergeCommitted = "mergeCommitted";
    /// <summary>Undo the merge commit of your branch into the team branch.</summary>
    public const string UndoMergeCommit = "undoMergeCommit";
    public static readonly string[] All = [Approve, AboutPlan, Land, Answer, CloseGoal, Pause, Unpause, CloseForNow, Resume, Retry, Show, MoveTo, Delete, Abort, Finish, UndoMerge, CloseRun, FinishAgain,
        ResolveConflicts, MergeCommitted, UndoMergeCommit, SendBack, AutoAccept, NoAutoAccept, UndoAccept, SharedFiles, CheckAgain, AllowEverything, NoAllowEverything];
}

internal static partial class FromPage
{
    /// <summary>The teams and runs, for the page.</summary>
    internal sealed record TeamsLoad : IPageMessage
    {
        public static string Type => "teams:load";
    }

    /// <summary>Adds a team, or saves changes to one; the answer is <see cref="ToPage.TeamDone"/>.</summary>
    internal sealed record TeamSave(TeamDefinition? Team = null, string RequestId = "") : IPageMessage
    {
        public static string Type => "teams:save";
    }

    /// <summary>Adds a team member, or saves changes to one; the answer is <see cref="ToPage.TeamDone"/>.</summary>
    internal sealed record MemberSave(TeamMember? Member = null, string RequestId = "") : IPageMessage
    {
        public static string Type => "members:save";
    }

    /// <summary>Deletes a team member and takes it out of its teams; the answer is <see cref="ToPage.TeamDone"/>.</summary>
    internal sealed record MemberDelete(string Id = "", string RequestId = "") : IPageMessage
    {
        public static string Type => "members:delete";
    }

    /// <summary>Deletes a team; the answer is <see cref="ToPage.TeamDone"/>.</summary>
    internal sealed record TeamDelete(string Id = "", string RequestId = "") : IPageMessage
    {
        public static string Type => "teams:delete";
    }

    /// <summary>Starts a run; the answer is <see cref="ToPage.TeamStarted"/>.</summary>
    /// <param name="TodoTask">The To do task the run belongs to (the page made one for a goal typed on the start page).</param>
    /// <param name="Workspace">The workspace it's started in.</param>
    /// <param name="AlsoTasks">The other To do tasks picked for it.</param>
    /// <param name="Files">Markdown files whose text is added to the goal when it starts.</param>
    /// <param name="Check">Null where there's no field for it: the one you typed for the repository, if you did.</param>
    /// <param name="KeepCheck">You typed or cleared the check yourself: the next run in the repository starts with it.</param>
    /// <param name="Caption">What you called the run on the start page: its name, in place of the goal's first line.</param>
    /// <param name="AllowEverything">The start page's Allow everything: members run every command without asking.</param>
    /// <param name="Team">Implement's window: the team as set up there, for this run only, in place of the saved one.</param>
    /// <param name="Plan">Implement's window: the subtasks you defined, in place of an Orchestrator's plan.</param>
    /// <param name="Branch">The team branch's name; empty: Termilly names it.</param>
    /// <param name="AllowEdits">Members change files without asking, and ask for the rest.</param>
    internal sealed record TeamStart(
        string RequestId = "", string TeamId = "", string Goal = "", string Folder = "", string BaseBranch = "", string? Check = null, bool Show = false,
        string? TodoTask = null, string? TodoOwner = null, string? Workspace = null, IReadOnlyList<string>? AlsoTasks = null,
        string? TodoTitle = null, IReadOnlyList<string?>? Files = null, bool KeepCheck = false, string? Caption = null, bool AllowEverything = false,
        TeamDefinition? Team = null, IReadOnlyList<PlannedStep>? Plan = null, string? Branch = null, bool AllowEdits = false) : IPageMessage
    {
        public static string Type => "team:start";
    }

    /// <summary>Which check the start page offers for a folder; the answer is <see cref="ToPage.TeamCheckOffer"/>.</summary>
    internal sealed record TeamCheckAsk(string RequestId = "", string Folder = "") : IPageMessage
    {
        public static string Type => "team:checkAsk";
    }

    /// <summary>Something you do in a run (<see cref="TeamActions"/>); the answer is <see cref="ToPage.TeamDone"/>.</summary>
    /// <param name="Finish">For Finish: where the changes go and what else to do.</param>
    /// <param name="Text">For Approve: what to do about a check that already fails, when the plan asked (CheckChoices).</param>
    /// <param name="Answers">For Approve: your answers to the plan's questions, in order (empty: the Orchestrator's suggestion).</param>
    /// <param name="Shared">For SharedFiles: which of the plan's (its place in the list).</param>
    internal sealed record TeamAction(
        string RequestId = "", string Run = "", string Action = "", int? Task = null, string? Item = null, string? Text = null, string? Member = null, bool Shown = false,
        FinishChoice? Finish = null, IReadOnlyList<string>? Answers = null, int Shared = 0) : IPageMessage
    {
        public static string Type => "team:action";
    }

    /// <summary>The page opened a member's terminal, as <see cref="ToPage.TeamOpen"/> asked.</summary>
    internal sealed record TeamMemberOpened(string Run = "", string Member = "", string Pane = "", string Launch = "") : IPageMessage
    {
        public static string Type => "team:memberOpened";
    }

    /// <summary>A member's terminal closed.</summary>
    internal sealed record TeamMemberClosed(string Pane = "") : IPageMessage
    {
        public static string Type => "team:memberClosed";
    }
}

internal static partial class ToPage
{
    internal sealed record TeamsState(IReadOnlyList<TeamDefinition> Teams, IReadOnlyList<TeamRun> Runs, IReadOnlyList<RoleTexts> Roles, IReadOnlyList<TeamMember> Members) : IHostMessage
    {
        public static string Type => "teams:state";
    }

    /// <summary>A run changed.</summary>
    internal sealed record TeamRunChanged(TeamRun Run) : IHostMessage
    {
        public static string Type => "team:run";
    }

    internal sealed record TeamStarted(string RequestId, string? Run, string? Error) : IHostMessage
    {
        public static string Type => "team:started";
    }

    /// <summary>The check for a folder: the one typed there last, else what its files suggest; empty when there's none.</summary>
    internal sealed record TeamCheckOffer(string RequestId, string Check) : IHostMessage
    {
        public static string Type => "team:checkOffer";
    }

    internal sealed record TeamDone(string RequestId, string? Error, SpecialistRefusal? Refused = null) : IHostMessage
    {
        public static string Type => "team:done";
    }

    /// <summary>Opens a member's terminal in the run's workspace, hidden unless <see cref="Shown"/>; the page answers with TeamMemberOpened.</summary>
    /// <param name="AllowEverything">Its agent starts running every command without asking.</param>
    internal sealed record TeamOpen(
        string Run, string Member, string Name, string Agent, string Model, bool ReadOnly, string Folder, string Prompt, string? Resume, bool Shown, string Launch,
        bool AllowEverything = false, bool AllowEdits = false, string Effort = "") : IHostMessage
    {
        public static string Type => "team:open";
    }

    /// <summary>Types a line into a member's agent and presses Enter.</summary>
    internal sealed record TeamType(string Pane, string Text) : IHostMessage
    {
        public static string Type => "team:type";
    }

    internal sealed record TeamClose(string Pane) : IHostMessage
    {
        public static string Type => "team:close";
    }

    /// <summary>Something in a run needs you: the notification center's Teams tab, a notice, the phone.</summary>
    /// <param name="Again">Told before and not answered yet.</param>
    internal sealed record TeamNeedsYou(string Run, string RunName, InboxItem Item, bool Again) : IHostMessage
    {
        public static string Type => "team:needsYou";
    }

    /// <summary>A member's terminal still waits for your answer: its notification again.</summary>
    internal sealed record TeamStillAsks(string Pane) : IHostMessage
    {
        public static string Type => "team:stillAsks";
    }
}
