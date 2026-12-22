using System.Text.Json;

namespace Termilly.Desktop.Teams;

/// <summary>What starts a run: the team, the goal, where, and the To do task it belongs to.</summary>
/// <param name="Check">The command that must pass before a task lands (empty: none).</param>
/// <param name="Show">Show the members' terminals from the start (hidden by default).</param>
/// <param name="AskPlan">The plan waits for your OK whatever the team says (a run an agent started).</param>
/// <param name="Workspace">The workspace it was started in.</param>
/// <param name="Also">The other To do tasks picked for it, besides the one its plan shows in.</param>
/// <param name="Files">Markdown files whose text is added to the goal when the run starts.</param>
/// <param name="AllowEverything">Members run every command without asking from the start.</param>
/// <param name="Team">The team for this run only, in place of the saved one.</param>
/// <param name="Plan">The subtasks you defined yourself; none: the Orchestrator plans, or the goal is the one task.</param>
/// <param name="Branch">The team branch's name; empty: from the run's name.</param>
internal sealed record RunStart(
    string TeamId, string Goal, string Folder, string BaseBranch, string Check, bool Show, RunTodo? Todo, bool AskPlan = false,
    string? Workspace = null, IReadOnlyList<string>? Also = null, string Title = "", IReadOnlyList<string?>? Files = null, string Caption = "",
    bool AllowEverything = false, TeamDefinition? Team = null, IReadOnlyList<PlannedStep>? Plan = null, string Branch = "", bool AllowEdits = false)
{
    /// <summary>Every To do task the run takes: the one its plan shows in, then the others.</summary>
    public IReadOnlyList<string> TodoTasks => [.. Todo is { } home ? new[] { home.Task } : [], .. Also ?? []];
}

/// <summary>
/// Runs agent teams: starts members when there's work for them, passes reports, questions and reviews between them
/// between turns, and lands approved tasks when you say. Every step is saved before anything is sent, so a restart
/// carries on; the rules come from <see cref="TaskFlow"/>, whatever an agent says.
/// </summary>
internal sealed partial class TeamEngine(
    ITeamDefinitions teams, ITeamRuns runs, ITeamTerminals terminals, ITeamGit git, ITeamView view, ITeamTodo todo, TimeProvider clock,
    ITeamFinish finish, ITeamBackgroundWork background, ITeamFiles files, TeamDefaults defaults)
{
    /// <summary>
    /// A builder whose turn ended while a background command ran is woken when it ends; one still quiet this long after
    /// is taken as stopped (reminded, then you're asked).
    /// </summary>
    public static readonly TimeSpan WakeAfterBackground = TimeSpan.FromMinutes(1);
    /// <summary>A builder's question goes to you anyway when the Orchestrator hasn't answered it by then.</summary>
    public static readonly TimeSpan QuestionFallback = TimeSpan.FromMinutes(10);
    /// <summary>A quiet Orchestrator with something waiting is reminded after this, twice at most.</summary>
    public static readonly TimeSpan RemindAfter = TimeSpan.FromMinutes(10);
    private const int MaxReminders = 2;
    private const int MaxMessages = 200;
    private const int NameLength = 48;
    private const string TeamBranchPrefix = "team/";

    private readonly Lock _lock = new();
    /// <summary>To do tasks with a run starting on them now: a second start waits for none, it's refused.</summary>
    private readonly HashSet<string> _starting = [];
    /// <summary>Runs changed in memory whose save failed: the next change saves them, even one that changes nothing.</summary>
    private readonly HashSet<string> _unsaved = new(StringComparer.Ordinal);
    /// <summary>Each run's landings, one at a time.</summary>
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, SemaphoreSlim> _landings = new();

    public IReadOnlyList<TeamDefinition> Teams() => teams.All();

    public IReadOnlyList<TeamRun> Runs() => runs.All();

    /// <summary>Starts a run: its team branch, its members as slots, and the Orchestrator (or the one task, for a team without one).</summary>
    public TeamRun Start(RunStart start)
    {
        var team = (start.Team is { } own ? Specialists.Checked(own) : teams.Find(start.TeamId)) ?? throw new TeamRuleException("There's no such team.");
        if (start.AskPlan)
        {
            team = team with { Asks = team.Asks with { Plan = true } };
        }
        var reserved = start.TodoTasks;
        lock (_lock)
        {
            var taken = runs.All().Where(r => r.State is not RunStates.Done).SelectMany(TodoTasksOf).Concat(_starting).ToHashSet(StringComparer.Ordinal);
            if (reserved.Any(taken.Contains))
            {
                throw new TeamRuleException("A team is already on that task.");
            }
            _starting.UnionWith(reserved);
        }
        try
        {
            return StartReserved(start, team);
        }
        finally
        {
            lock (_lock)
            {
                _starting.ExceptWith(reserved);
            }
        }
    }

    private TeamRun StartReserved(RunStart start, TeamDefinition team)
    {
        var baseBranch = start.BaseBranch.Length > 0 ? start.BaseBranch : git.CurrentBranch(start.Folder) ?? throw new TeamRuleException("The folder isn't a git repository.");
        // What you called it on the start page, else what the goal (or its first file) is about.
        var name = NameOf(start.Caption.Trim().Length > 0 ? start.Caption : TeamGoal.Subject(start.Goal, start.Files, files));
        var id = Guid.NewGuid().ToString("N")[..8];
        var teamBranch = start.Branch.Trim() is { Length: > 0 } named ? named : $"{TeamBranchPrefix}{Worktrees.BranchName(name).ToLowerInvariant()}-{id[..4]}";
        var run = new TeamRun
        {
            Id = id, TeamId = team.Id, Team = team, Goal = TeamGoal.WithFiles(start.Goal, start.Folder, start.Files ?? [], files), Asked = start.Files is { Count: > 0 } ? start.Goal.Trim() : "", Files = TeamGoal.Paths(start.Files), Title = start.Title.Trim(), Name = name, Folder = start.Folder, BaseBranch = baseBranch,
            TeamBranch = teamBranch, Check = start.Check.Trim(), ShowTerminals = start.Show, Todo = start.Todo, Started = clock.GetUtcNow(),
            AlsoTodo = [.. start.Also ?? []], Workspace = start.Workspace, StartCheck = start.Check.Trim().Length > 0 ? new RunStartCheck() : null,
            Members = MembersOf(team, start.Show, planned: start.Plan is { Count: > 0 }), AllowEverything = start.AllowEverything, AllowEdits = start.AllowEdits,
        };
        run.LandingFolder = git.StartTeamBranch(start.Folder, teamBranch, baseBranch);
        lock (_lock)
        {
            if (Find(run, TeamRoles.Orchestrator) is { } orchestrator)
            {
                Say(run, TeamParties.You, orchestrator.Id, MessageKinds.Task, run.Goal);
                Launch(run, orchestrator, run.Folder, TeamBriefs.For(defaults, run, orchestrator, null));
            }
            else
            {
                // No Orchestrator (Quick fix): the goal is the one task, unless you defined the subtasks yourself.
                run.Tasks.AddRange(start.Plan is { Count: > 0 } plan ? StepsOf(run, plan) : [new RunTask { Number = 1, Title = run.Name, Details = run.Goal }]);
                AddStandingReviews(run);
                run.State = RunStates.PlanReady;
                AfterPlan(run);
            }
            foreach (var task in TodoTasksOf(run))
            {
                todo.InProgress(task);
            }
            Save(run);
            RunStartCheck(run);
        }
        return run;
    }

    /// <summary>Every To do task a run has: the one its plan shows in, then the others picked for it.</summary>
    private static IEnumerable<string> TodoTasksOf(TeamRun run) => [.. run.Todo is { } home ? new[] { home.Task } : [], .. run.AlsoTodo];

    /// <summary>The run is listed in this workspace from now on (one an agent started, or one whose workspace is gone).</summary>
    public void MoveTo(string runId, string workspace) => Change(runId, run => run.Workspace = workspace);

    /// <summary>The page opened a member's terminal.</summary>
    public void MemberOpened(string runId, string memberId, string pane, string launch)
    {
        lock (_lock)
        {
            if (runs.Find(runId) is null or { State: RunStates.Finished })
            {
                terminals.Close(pane); // the run was deleted, or finished, while its terminal was opening
                return;
            }
            Change(runId, run =>
            {
                if (Member(run, memberId) is { } member)
                {
                    if (member.Launch != launch)
                    {
                        terminals.Close(pane); // its task was taken away, or it was started anew, while this one opened
                        return;
                    }
                    member.Pane = pane;
                    member.State = MemberStates.Starting;
                    member.StopWaitingOnBackground(); // a new terminal: what the old one waited on is gone
                    EndWait(run, member);
                    member.AskingOver();
                }
            });
        }
    }

    /// <summary>A member's terminal closed (you closed it, or Termilly did after its task).</summary>
    public void PaneClosed(string pane) => ForPane(pane, (run, member) =>
    {
        member.Pane = null;
        member.State = MemberStates.Off;
        if (member.Task is not { } number || run.Tasks.FirstOrDefault(t => t.Number == number) is not { } task)
        {
            return;
        }
        if (member.Role == TeamRoles.Reviewer)
        {
            task.Reviewing &= member.Specialist;
            member.Task = null;
            StartReview(run);
        }
        else if (task.State is TeamTaskStates.Working or TeamTaskStates.Blocked or TeamTaskStates.SentBack)
        {
            if (task.State == TeamTaskStates.SentBack)
            {
                TaskFlow.Start(task, member.Id);
            }
            TaskFlow.Fail(task, "Its terminal was closed.");
            member.Task = null;
            Failed(run, task, member);
            if (member.Specialist)
            {
                StartReady(run); // another task may wait for this one
            }
        }
    });

    /// <summary>Shows or hides a member's terminal on the run's page.</summary>
    public void Show(string runId, string memberId, bool shown) => Change(runId, run =>
    {
        if (Member(run, memberId) is { } member)
        {
            member.Shown = shown;
        }
    });

    /// <summary>
    /// An agent's state from its hooks: working, or its turn over. A turn's end is when lines waiting for it are typed
    /// and a builder that didn't report is reminded once, then you're asked.
    /// </summary>
    public void AgentState(string pane, string state, string? session, decimal? cost) => ForPane(pane, (run, member) =>
    {
        if (session is { Length: > 0 })
        {
            // What the member runs (a test starting a fake agent, a nested claude) inherits its terminal and reports
            // as it: only the member's own session speaks for it. Its own /clear moves it (SessionReplaced); once it
            // has ended, an agent started there again by hand (its state, not a cost alone) is the member's.
            if (member.Session is { } own && own != session)
            {
                if (member.State != MemberStates.Off || state.Length == 0)
                {
                    return;
                }
                member.Cost = 0; // a new session's cost starts at nothing
            }
            member.Session = session;
        }
        if (cost is { } spent && spent > member.Cost)
        {
            run.Cost += spent - member.Cost;
            member.Cost = spent;
            CheckCost(run);
        }
        Waits(run, member, state);
        switch (state)
        {
            case AgentStates.Working:
                member.State = MemberStates.Working;
                member.QuietSince = null;
                member.Reminders = 0;
                member.StopWaitingOnBackground();
                break;
            case AgentStates.NeedsInput:
                member.State = MemberStates.Asking;
                break;
            case AgentStates.Done or AgentStates.Idle when member.State == MemberStates.Limited:
                break; // the turn its limit stopped
            case AgentStates.Idle:
                // Its agent started, or goes on after a compaction: no turn ended, so it owes no report yet.
                (member.State, member.QuietSince) = (MemberStates.Waiting, clock.GetUtcNow());
                TypePending(run, member);
                break;
            case AgentStates.Done:
                member.State = MemberStates.Waiting;
                member.QuietSince = clock.GetUtcNow();
                TurnEnded(run, member);
                break;
            case AgentStates.Exited:
                member.State = MemberStates.Off;
                member.StopWaitingOnBackground();
                break;
            default:
                break;
        }
    });

    /// <summary>A member's own agent started another session in place of its own (/clear): it follows that one.</summary>
    public void SessionReplaced(string pane, string session) => ForPane(pane, (_, member) =>
    {
        member.Session = session;
        member.Cost = 0; // a new session's cost starts at nothing
    });

    /// <summary>Questions past their wait go to you; a quiet Orchestrator with something waiting is reminded; idle members sleep.</summary>
    public void Tick()
    {
        foreach (var id in runs.All().Where(r => r.State is RunStates.Running or RunStates.Paused or RunStates.Planning or RunStates.PlanReady).Select(r => r.Id))
        {
            Change(id, run =>
            {
                var now = clock.GetUtcNow();
                foreach (var item in run.Inbox.Where(i => !i.ForYou && i.Answer is null && now - i.At >= QuestionFallback))
                {
                    item.ForYou = true;
                    Tell(run, item);
                }
                RemindOrchestrator(run, now);
                WokenAfterBackground(run, now);
                LongWaits(run, now);
                LimitsOver(run, now);
                Sleep(run, now);
            });
        }
        SweepLeftovers();
    }

    private static List<RunMember> MembersOf(TeamDefinition team, bool shown, bool planned)
    {
        var members = new List<RunMember>();
        // Without an Orchestrator the goal is one task: a second builder would never get work.
        var plans = planned || team.Members.Any(m => m.Role == TeamRoles.Orchestrator);
        var builders = plans ? Math.Max(1, team.BuildersAtOnce) : 1;
        foreach (var spec in team.Members.Where(m => m.Specialist is null))
        {
            if (spec.Role == TeamRoles.Builder)
            {
                for (var i = 1; i <= builders; i++)
                {
                    members.Add(new RunMember { Id = $"b{i}", Role = spec.Role, Agent = spec.Agent, Model = spec.Model, Effort = spec.Effort, Name = $"Builder {i}", Shown = shown });
                }
            }
            else if (members.All(m => m.Role != spec.Role))
            {
                members.Add(new RunMember { Id = spec.Role, Role = spec.Role, Agent = spec.Agent, Model = spec.Model, Effort = spec.Effort, Name = RoleName(spec.Role), Shown = shown });
            }
        }
        // Only a plan gives a specialist a task, or its being on every task.
        members.AddRange(team.Members.Where(m => m.Specialist is { } s && (plans || s.EveryTask)).Select((spec, i) =>
            new RunMember { Id = $"s{i + 1}", Role = spec.Role, Agent = spec.Agent, Model = spec.Model, Effort = spec.Effort, Name = spec.Specialist!.Name, Specialist = true, Shown = shown }));
        return members;
    }

    private static string RoleName(string role) => role switch
    {
        TeamRoles.Orchestrator => "Orchestrator",
        TeamRoles.Reviewer => "Reviewer",
        TeamRoles.Designer => "Designer",
        _ => "Builder",
    };

    /// <summary>A run's name: the goal's first line, cut short; without the colon a To do task's title has before its description.</summary>
    internal static string NameOf(string goal)
    {
        var line = goal.Trim().Split('\n')[0].Trim().TrimEnd('.', ':');
        return line.Length <= NameLength ? line : line[..NameLength].TrimEnd();
    }

    private void Launch(TeamRun run, RunMember member, string folder, string brief)
    {
        member.QuietSince = null;
        member.Reminders = 0;
        Open(run, member, folder, prompt: brief, brief);
    }

    /// <summary>Saves the run and tells the page.</summary>
    private void Save(TeamRun run)
    {
        if (run.Messages.Count > MaxMessages)
        {
            run.Messages.RemoveRange(0, run.Messages.Count - MaxMessages);
        }
        TaskFlow.FollowReviews(run);
        try
        {
            runs.Save(run);
        }
        catch
        {
            _unsaved.Add(run.Id);
            throw;
        }
        _unsaved.Remove(run.Id);
        view.RunChanged(run);
    }

    /// <summary>A run as it's written, to tell whether a change changed anything.</summary>
    private static string Snapshot(TeamRun run) => JsonSerializer.Serialize(run, TeamJson.Options);

    /// <summary>
    /// Saves the run and tells the page, unless it's as it was: members' hooks and the tick repeat what's known, and
    /// each message redraws what shows the run.
    /// </summary>
    private void SaveIfChanged(TeamRun run, string before)
    {
        if (Snapshot(run) != before || _unsaved.Contains(run.Id))
        {
            Save(run);
        }
    }

    /// <summary>Changes a run under the lock, then saves it if it changed; a rule broken throws to the caller with nothing saved.</summary>
    private void Change(string runId, Action<TeamRun> change)
    {
        lock (_lock)
        {
            var run = runs.Find(runId) ?? throw new TeamRuleException("There's no such run.");
            var before = Snapshot(run);
            change(run);
            SaveIfChanged(run, before);
        }
    }

    private void ForPane(string pane, Action<TeamRun, RunMember> change)
    {
        lock (_lock)
        {
            foreach (var run in runs.All())
            {
                if (run.Members.FirstOrDefault(m => m.Pane == pane) is { } member)
                {
                    var before = Snapshot(run);
                    change(run, member);
                    SaveIfChanged(run, before);
                    return;
                }
            }
        }
    }

    private static RunMember? Member(TeamRun run, string id) => run.Members.FirstOrDefault(m => m.Id == id);

    /// <summary>Our member of a role; a specialist that works as one is not it.</summary>
    private static RunMember? Find(TeamRun run, string role) => run.Members.FirstOrDefault(m => m.Role == role && !m.Specialist);

    private void Say(TeamRun run, string from, string to, string kind, string text) => run.Messages.Add(new TeamMessage(from, to, kind, text, clock.GetUtcNow()));

    /// <summary>A line as it's typed into an agent: control characters (a paste's end, Esc, Enter) become spaces.</summary>
    internal static string Plain(string text) => new([.. text.Select(c => char.IsControl(c) ? ' ' : c)]);

    /// <summary>Types a line into a member's terminal, as plain text.</summary>
    private void TypeTo(string pane, string text) => terminals.Type(pane, Plain(text));

    private string NewId() => $"i{clock.GetUtcNow().ToUnixTimeMilliseconds():x}{Guid.NewGuid().ToString("N")[..4]}";
}
