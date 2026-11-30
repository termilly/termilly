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

/// <summary>One task in a run's plan.</summary>
internal sealed record RunTask
{
    public int Number { get; init; }
    public string Title { get; init; } = "";
    /// <summary>What it must do, from the plan.</summary>
    public string Details { get; init; } = "";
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
    /// <summary>Whether you show its terminal in the Teams window; hidden by default.</summary>
    public bool Shown { get; set; }
    /// <summary>Its Claude Code cost so far, across its sessions.</summary>
    public decimal Cost { get; set; }
    /// <summary>How many reminders it got while quiet, since it last worked.</summary>
    public int Reminders { get; set; }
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
    /// <summary>What the plan said besides its tasks.</summary>
    public string PlanNote { get; set; } = "";
    public decimal Cost { get; set; }
    public DateTimeOffset Started { get; init; }
    /// <summary>The state before Close for now, to go back to on Resume.</summary>
    public string? ClosedFrom { get; set; }
}
