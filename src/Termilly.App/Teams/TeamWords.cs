namespace Termilly.Desktop.Teams;

// The closed sets agent teams use, written once: the page reads the same words (js/constants.js is made from them).

/// <summary>What a member does in a team.</summary>
internal static class TeamRoles
{
    /// <summary>Plans and hands out work; writes no code.</summary>
    public const string Orchestrator = "orchestrator";
    /// <summary>Writes code for one task at a time, in that task's folder.</summary>
    public const string Builder = "builder";
    /// <summary>Reads a task's folder and approves or sends back each commit; changes nothing.</summary>
    public const string Reviewer = "reviewer";
    /// <summary>Makes mock-ups for a design task; you pick one.</summary>
    public const string Designer = "designer";
    public static readonly string[] All = [Orchestrator, Builder, Reviewer, Designer];

    /// <summary>A role as a run and the page name it.</summary>
    public static string NameOf(string role) => role switch
    {
        Orchestrator => "Orchestrator",
        Reviewer => "Reviewer",
        Designer => "Designer",
        _ => "Builder",
    };
}

/// <summary>When Termilly starts a member.</summary>
internal static class TeamStarts
{
    /// <summary>With the run, and for all of it (the Orchestrator).</summary>
    public const string EveryRun = "run";
    /// <summary>One session per task, up to the team's builders at once.</summary>
    public const string PerTask = "task";
    /// <summary>A fresh session for each commit a builder reports.</summary>
    public const string PerCommit = "commit";
    /// <summary>Only for a task the plan marks as design.</summary>
    public const string DesignTasks = "design";
    public static readonly string[] All = [EveryRun, PerTask, PerCommit, DesignTasks];
}

/// <summary>A run's state, from planning to closed.</summary>
internal static class RunStates
{
    /// <summary>The Orchestrator is reading the code and writing a plan.</summary>
    public const string Planning = "planning";
    /// <summary>The plan waits for your OK.</summary>
    public const string PlanReady = "plan-ready";
    /// <summary>Tasks start as their conditions are met.</summary>
    public const string Running = "running";
    /// <summary>No new tasks start (Pause, or the cost limit reached); running ones go on.</summary>
    public const string Paused = "paused";
    /// <summary>Closed for now: its terminals are closed, their sessions kept to resume.</summary>
    public const string Closed = "closed";
    /// <summary>You pressed Finish the run: its steps run, then its page stays, saying what was done, until you close it.</summary>
    public const string Finished = "finished";
    /// <summary>Closed for good: you closed the run (or the goal, before there was a summary).</summary>
    public const string Done = "done";
    public static readonly string[] All = [Planning, PlanReady, Running, Paused, Closed, Finished, Done];
}

/// <summary>Where a finished run's changes go (the summary's Where the changes are).</summary>
internal static class FinishChanges
{
    /// <summary>Merged into the branch the run started from, in your folder; nothing is pushed.</summary>
    public const string Merge = "merge";
    /// <summary>The team branch pushed and a pull request opened into yours, the summary as its description.</summary>
    public const string PullRequest = "pr";
    /// <summary>Left on the team branch, to merge later yourself.</summary>
    public const string Keep = "keep";
    public static readonly string[] All = [Merge, PullRequest, Keep];
}

/// <summary>The steps Finish the run takes, in this order; only those you ticked.</summary>
internal static class FinishStepKinds
{
    public const string Save = "save";
    public const string Merge = FinishChanges.Merge;
    public const string PullRequest = FinishChanges.PullRequest;
    public const string Keep = FinishChanges.Keep;
    public const string Todo = "todo";
    public const string Worktrees = "worktrees";
    public const string Branches = "branches";
    public static readonly string[] All = [Save, Merge, PullRequest, Keep, Todo, Worktrees, Branches];
}

/// <summary>Where a step of Finish the run is.</summary>
internal static class FinishStepStates
{
    public const string Waiting = "waiting";
    public const string Doing = "doing";
    public const string Done = "done";
    /// <summary>It failed: the steps after it are skipped.</summary>
    public const string Failed = "failed";
    public const string Skipped = "skipped";
    public static readonly string[] All = [Waiting, Doing, Done, Failed, Skipped];
}

/// <summary>A task's state; only <see cref="TaskFlow"/> changes it.</summary>
internal static class TeamTaskStates
{
    public const string Planned = "planned";
    public const string Ready = "ready";
    public const string Working = "working";
    /// <summary>Its builder asked a question and waits for the answer.</summary>
    public const string Blocked = "blocked";
    public const string InReview = "review";
    public const string SentBack = "sent-back";
    /// <summary>Approved by the Reviewer: waits for you to accept it into the team branch.</summary>
    public const string Approved = "approved";
    public const string Landing = "landing";
    public const string Landed = "landed";
    public const string Failed = "failed";
    public static readonly string[] All = [Planned, Ready, Working, Blocked, InReview, SentBack, Approved, Landing, Landed, Failed];
}

/// <summary>What waits on you in a run.</summary>
internal static class InboxKinds
{
    public const string Plan = "plan";
    public const string Question = "question";
    public const string Land = "land";
    public const string Goal = "goal";
    /// <summary>A builder's turn ended on its task with no report.</summary>
    public const string NoReport = "no-report";
    /// <summary>The run reached its cost limit and paused.</summary>
    public const string Cost = "cost";
    /// <summary>A design task's mock-ups: you pick one.</summary>
    public const string Design = "design";
    /// <summary>A task that failed to be accepted couldn't be undone: the team branch needs fixing by hand first.</summary>
    public const string Stuck = "stuck";
    /// <summary>A task failed (its builder gave up, or its terminal was closed): Retry, or leave it.</summary>
    public const string Failed = "failed";
    /// <summary>The check already fails on the branch the run started from: fix it first, or run without it.</summary>
    public const string Check = "check";
    /// <summary>An agent's usage limit is back only much later: wait, or close the run for now.</summary>
    public const string Limit = "limit";
    public static readonly string[] All = [Plan, Question, Land, Goal, NoReport, Cost, Design, Stuck, Failed, Check, Limit];
}

/// <summary>The check on the branch a run starts from, before any task.</summary>
internal static class StartCheckStates
{
    public const string Running = "running";
    public const string Passed = "passed";
    public const string Failed = "failed";
    public static readonly string[] All = [Running, Passed, Failed];
}

/// <summary>What you said about tasks of a plan that change the same files.</summary>
internal static class SharedChoices
{
    /// <summary>Each waits for the one before it.</summary>
    public const string InOrder = "inOrder";
    /// <summary>They run side by side, as planned.</summary>
    public const string AsIs = "asIs";
    public static readonly string[] All = [InOrder, AsIs];
}

/// <summary>What to do about a check that already fails, as its buttons say it.</summary>
internal static class CheckChoices
{
    /// <summary>A task that fixes it goes before the others.</summary>
    public const string FixFirst = "Fix it first";
    /// <summary>The run has no check: only the Reviewer looks at its tasks.</summary>
    public const string Without = "Run without the check";
    public static readonly string[] All = [FixFirst, Without];
}

/// <summary>A plan's usage windows.</summary>
internal static class LimitWindows
{
    public const string FiveHour = "five-hour";
    public const string Weekly = "weekly";
    /// <summary>The agent was refused, and its figures don't say by which.</summary>
    public const string Unknown = "unknown";
    public static readonly string[] All = [FiveHour, Weekly, Unknown];
}

/// <summary>What a member is doing, for the Map and the rail.</summary>
internal static class MemberStates
{
    /// <summary>Not started yet, or closed after its task.</summary>
    public const string Off = "off";
    public const string Starting = "starting";
    public const string Working = "working";
    /// <summary>Its turn ended; it waits for something.</summary>
    public const string Waiting = "waiting";
    /// <summary>It needs you (a permission prompt, its question passed on).</summary>
    public const string Asking = "asking";
    /// <summary>Its agent's usage limit is used up: it goes on by itself once that's back.</summary>
    public const string Limited = "limited";
    public static readonly string[] All = [Off, Starting, Working, Waiting, Asking, Limited];
}

/// <summary>What a message between members is, for its colour on the Map.</summary>
internal static class MessageKinds
{
    public const string Task = "task";
    public const string Report = "report";
    public const string Question = "question";
    public const string Answer = "answer";
    public const string Review = "review";
    public const string SendBack = "sendback";
    public const string Landed = "landed";
    public const string Note = "note";
    public static readonly string[] All = [Task, Report, Question, Answer, Review, SendBack, Landed, Note];
}

/// <summary>Who a message is from or to besides members.</summary>
internal static class TeamParties
{
    public const string You = "you";
    public const string Termilly = "termilly";
}

/// <summary>The agents a member can be: every agent Termilly knows (AgentKinds).</summary>
internal static class TeamAgents
{
    public const string Claude = AgentKinds.Claude;
    public const string Codex = AgentKinds.Codex;
    public const string Copilot = AgentKinds.Copilot;
    public const string OpenCode = AgentKinds.OpenCode;
    public static readonly string[] All = [Claude, Codex, Copilot, OpenCode];
}
