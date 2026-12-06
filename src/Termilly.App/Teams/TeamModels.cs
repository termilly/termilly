namespace Termilly.Desktop.Teams;

// What a team and a run are. Saved as JSON (camelCase) and sent to the page as they are.

/// <summary>One member of a team: a role, the agent and model it runs, and when Termilly starts it.</summary>
internal sealed record TeamMemberSpec(string Role, string Agent, string Model, string Starts);

/// <summary>What waits for your OK in a team's runs.</summary>
internal sealed record TeamAsks(bool Plan = true, bool Land = true, bool Goal = true);

/// <summary>
/// A team: a set of roles, not a crew of running agents, kept apart from workspaces. Only a run's goal, folder,
/// branch and check change from one run to the next.
/// </summary>
/// <param name="CostLimit">The run pauses when its Claude Code cost reaches this (0: no limit).</param>
/// <param name="SleepAfterMinutes">An idle member's session ends after this, to resume when it has work (0: never).</param>
internal sealed record TeamDefinition(
    string Id, string Name, IReadOnlyList<TeamMemberSpec> Members, TeamAsks Asks, int BuildersAtOnce, decimal CostLimit, int SleepAfterMinutes,
    bool BuiltIn = false);

/// <summary>A question the plan asks you first: its choices, the Orchestrator's suggestion, and your answer once approved.</summary>
internal sealed record PlanQuestion(string Question, IReadOnlyList<string> Choices, string Recommended)
{
    public string? Answer { get; set; }
}

/// <summary>One task in a run's plan.</summary>
internal sealed record RunTask
{
    public int Number { get; init; }
    public string Title { get; init; } = "";
    /// <summary>What it must do, from the plan.</summary>
    public string Details { get; init; } = "";
    /// <summary>How the Reviewer will know it's done, from the plan.</summary>
    public string DoneWhen { get; init; } = "";
    /// <summary>The files the plan expects it to change.</summary>
    public IReadOnlyList<string> Files { get; init; } = [];
    /// <summary>Builder, or Designer for a design task.</summary>
    public string Role { get; init; } = TeamRoles.Builder;
    /// <summary>Tasks that must land first.</summary>
    public IReadOnlyList<int> After { get; init; } = [];
    public string State { get; set; } = TeamTaskStates.Planned;
    /// <summary>The member working on it now, if any.</summary>
    public string? Member { get; set; }
    /// <summary>Its worktree, made when it starts.</summary>
    public string? Folder { get; set; }
    public string? Branch { get; set; }
    /// <summary>The commit its builder reported; a review and a landing are tied to it.</summary>
    public string? Commit { get; set; }
    public string? Summary { get; set; }
    /// <summary>What the Reviewer found last; the next review is given it.</summary>
    public string? Findings { get; set; }
    /// <summary>A question its builder asked and the answers given, kept for the next session on it.</summary>
    public List<string> Answers { get; init; } = [];
    /// <summary>How many times it went back to its builder.</summary>
    public int Rounds { get; set; }
    /// <summary>Its builder was reminded to report once in this spell of work; the next quiet turn asks you.</summary>
    public bool Reminded { get; set; }
    /// <summary>Its Reviewer is on it now.</summary>
    public bool Reviewing { get; set; }
    /// <summary>What accepting it changed on the team branch.</summary>
    public ChangeCount? Changes { get; set; }
}

/// <summary>What a change does to files: how many, and the lines added and removed.</summary>
internal sealed record ChangeCount(int Files, int Added, int Removed)
{
    /// <summary>From git diff --numstat: a line per file, "added removed path" ("-" for a binary file's lines).</summary>
    public static ChangeCount FromNumstat(string numstat)
    {
        int files = 0, added = 0, removed = 0;
        foreach (var line in numstat.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var parts = line.Split('\t');
            files++;
            added += int.TryParse(parts[0], out var a) ? a : 0;
            removed += parts.Length > 1 && int.TryParse(parts[1], out var r) ? r : 0;
        }
        return new ChangeCount(files, added, removed);
    }
}

/// <summary>What the Orchestrator says a task does now, for the summary.</summary>
internal sealed record TaskNote(int Number, string Says);

/// <summary>Whether the team branch can be merged into yours as it is, and why not.</summary>
/// <param name="Files">The files that conflict, when that's why it doesn't merge.</param>
internal sealed record MergeCheck(bool Ok, string Why, IReadOnlyList<string>? Files = null);

/// <summary>
/// Resolve conflicts (#113): your branch merged into the team branch in the team's folder, its conflicts settled in the
/// Git window, then the merge commit checked there.
/// </summary>
internal sealed class RunResolve
{
    /// <summary>The team branch before the merge, to undo it to.</summary>
    public string Before { get; init; } = "";
    /// <summary>The merge commit, once you committed it.</summary>
    public string? Commit { get; set; }
    public bool Checking { get; set; }
    /// <summary>What the check said when it failed after the merge commit.</summary>
    public string? CheckFailed { get; set; }
}

/// <summary>
/// A run's summary, once every task is accepted: the Orchestrator's verdict, a sentence per task and what it noticed
/// on the way, with Termilly's numbers (what the team branch changed, whether it merges into yours).
/// </summary>
internal sealed record RunSummary(
    bool Met, string Text, IReadOnlyList<TaskNote> Tasks, IReadOnlyList<string> Noticed, ChangeCount? Total, MergeCheck? Merge, DateTimeOffset At);

/// <summary>What you picked in the summary before Finish the run.</summary>
/// <param name="Changes">One of FinishChanges.</param>
/// <summary>What Finish the run does. DeleteBranches: the run's branches go once their work is merged (with RemoveWorktrees only).</summary>
internal sealed record FinishChoice(string Changes, bool RemoveWorktrees, bool TickTodo, bool SaveSummary, bool DeleteBranches = false);

/// <summary>One step of Finish the run, as its column shows it.</summary>
internal sealed record FinishStep
{
    public string Kind { get; init; } = "";
    public string State { get; set; } = FinishStepStates.Waiting;
    public string Text { get; set; } = "";
    /// <summary>A line under it: what it did, or why it failed.</summary>
    public string Detail { get; set; } = "";
}

/// <summary>Finish the run: what you picked, its steps, and what they left to undo or open.</summary>
internal sealed record RunFinish
{
    public FinishChoice Choice { get; init; } = null!;
    public List<FinishStep> Steps { get; init; } = [];
    /// <summary>Every step ran, or one failed: the page says what was done.</summary>
    public bool Ended { get; set; }
    /// <summary>Your branch before the merge, and the merge: Undo the merge puts it back.</summary>
    public string? MergedFrom { get; set; }
    public string? MergeCommit { get; set; }
    public bool Undone { get; set; }
    public int? PullRequest { get; set; }
    public string? PullRequestUrl { get; set; }
    /// <summary>Where the summary was saved in the repository.</summary>
    public string? SavedAs { get; set; }
    /// <summary>Where the team branch was when it was deleted after the merge: Undo the merge makes it again there.</summary>
    public string? DeletedTeamTip { get; set; }
    /// <summary>Every folder the worktree removal left behind (a terminal still in it) has gone: the tick stops trying.</summary>
    public bool LeftoversGone { get; set; }
}

/// <summary>A member of a run: a slot ("Builder 1") with the terminal it has now, if any.</summary>
internal sealed record RunMember
{
    public string Id { get; init; } = "";
    public string Role { get; init; } = "";
    public string Agent { get; init; } = TeamAgents.Claude;
    public string Model { get; init; } = "";
    /// <summary>What it's called: "Orchestrator", "Builder 1".</summary>
    public string Name { get; init; } = "";
    /// <summary>Its terminal while it's open.</summary>
    public string? Pane { get; set; }
    /// <summary>Its agent's session, to resume it after Close for now.</summary>
    public string? Session { get; set; }
    public int? Task { get; set; }
    public string State { get; set; } = MemberStates.Off;
    /// <summary>What it's doing, in a line, for the Map.</summary>
    public string Doing { get; set; } = "";
    /// <summary>When its last turn ended, for reminders and sleep.</summary>
    public DateTimeOffset? QuietSince { get; set; }
    /// <summary>Whether you show its terminal on the run's page; hidden by default.</summary>
    public bool Shown { get; set; }
    /// <summary>Its Claude Code cost so far, across its sessions.</summary>
    public decimal Cost { get; set; }
    /// <summary>How many reminders it got while quiet, since it last worked.</summary>
    public int Reminders { get; set; }
    /// <summary>Its turn ended while a background command ran: it's woken when that ends, so it hasn't stopped.</summary>
    public bool WaitsOnBackground { get; set; }
    /// <summary>Since when nothing runs in the background while it still waits on it (null while something runs).</summary>
    public DateTimeOffset? BackgroundEnded { get; set; }

    /// <summary>It worked again, or its agent or terminal went: it waits on no background command now.</summary>
    public void StopWaitingOnBackground() => (WaitsOnBackground, BackgroundEnded) = (false, null);
}

/// <summary>Something waiting on you, answered once.</summary>
internal sealed record InboxItem
{
    public string Id { get; init; } = "";
    public string Kind { get; init; } = "";
    public int? Task { get; init; }
    public string From { get; init; } = "";
    public string Text { get; init; } = "";
    public IReadOnlyList<string> Choices { get; init; } = [];
    public string? Recommended { get; init; }
    public DateTimeOffset At { get; init; }
    /// <summary>A builder's question: shown to you once the Orchestrator passes it on, or after a while anyway.</summary>
    public bool ForYou { get; set; } = true;
    public string? Answer { get; set; }
}

/// <summary>A message between members (or you, or Termilly), for the Map and the notification center.</summary>
internal sealed record TeamMessage(string From, string To, string Kind, string Text, DateTimeOffset At);

/// <summary>A line waiting to be typed into a member's terminal when its turn ends.</summary>
internal sealed record PendingLine(string Member, string Text);

/// <summary>The To do task a run belongs to: its plan shows there as steps.</summary>
internal sealed record RunTodo(string Task, string? Owner);

/// <summary>One team run: a goal given to a team in a folder.</summary>
internal sealed record TeamRun
{
    public string Id { get; init; } = "";
    public string TeamId { get; init; } = "";
    /// <summary>The team as it was when the run started; editing the team later doesn't change a running one.</summary>
    public TeamDefinition Team { get; init; } = null!;
    public string Goal { get; init; } = "";
    /// <summary>What you wrote, when files were added to the goal; empty otherwise.</summary>
    public string Asked { get; init; } = "";
    /// <summary>The Markdown files picked for the run; the summary links back to them.</summary>
    public IReadOnlyList<string> Files { get; init; } = [];
    /// <summary>The To do task's own title, word for word, when the page started the run from one; empty otherwise.</summary>
    public string Title { get; init; } = "";
    /// <summary>A short name for the run, from the goal.</summary>
    public string Name { get; init; } = "";
    /// <summary>The repository the run works in.</summary>
    public string Folder { get; init; } = "";
    public string BaseBranch { get; init; } = "";
    /// <summary>Where landed tasks go; never pushed.</summary>
    public string TeamBranch { get; init; } = "";
    /// <summary>The worktree with the team branch checked out, where tasks are merged and checked.</summary>
    public string LandingFolder { get; set; } = "";
    /// <summary>What must pass before a task lands (empty: nothing).</summary>
    public string Check { get; init; } = "";
    public string State { get; set; } = RunStates.Planning;
    public bool ShowTerminals { get; init; }
    public RunTodo? Todo { get; set; }
    /// <summary>The other To do tasks picked for the run: in progress with it, done when its goal is closed.</summary>
    public IReadOnlyList<string> AlsoTodo { get; init; } = [];
    /// <summary>The workspace it was started in, where the sidebar lists it; none yet for a run an agent started.</summary>
    public string? Workspace { get; set; }
    public List<RunTask> Tasks { get; init; } = [];
    public List<RunMember> Members { get; init; } = [];
    public List<InboxItem> Inbox { get; init; } = [];
    public List<TeamMessage> Messages { get; init; } = [];
    public List<PendingLine> Pending { get; init; } = [];
    /// <summary>What the plan said besides its tasks: how the Orchestrator would do it.</summary>
    public string PlanNote { get; set; } = "";
    /// <summary>What the plan leaves out on purpose.</summary>
    public IReadOnlyList<string> PlanLeftOut { get; set; } = [];
    /// <summary>What the Orchestrator asks you before it starts, answered when you approve.</summary>
    public List<PlanQuestion> PlanQuestions { get; set; } = [];
    public decimal Cost { get; set; }
    public DateTimeOffset Started { get; init; }
    /// <summary>The state before Close for now, to go back to on Resume.</summary>
    public string? ClosedFrom { get; set; }
    /// <summary>When the check last passed on the team branch (after the last task accepted, it covers them all).</summary>
    public DateTimeOffset? CheckedAt { get; set; }
    /// <summary>Its summary, once every task is accepted.</summary>
    public RunSummary? Summary { get; set; }
    /// <summary>Finish the run, once you pressed it.</summary>
    public RunFinish? Finish { get; set; }
    /// <summary>Your branch merged into the team branch to settle their conflicts, once you pressed Resolve conflicts.</summary>
    public RunResolve? Resolve { get; set; }
}
