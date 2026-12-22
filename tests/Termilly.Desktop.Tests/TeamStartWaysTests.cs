using System.Text.Json;
using System.Text.Json.Nodes;
using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Platform;
using Termilly.Desktop.Services;
using Termilly.Desktop.Teams;
using Termilly.Shared;

namespace Termilly.Desktop.Tests;

/// <summary>
/// The ways a run is started today, pinned: the page's team:start (the start page, the To do and issue pickers) and an
/// agent's start_team. New ways in must leave what these build exactly as it is.
/// </summary>
public sealed class TeamStartWaysTests
{
    private static readonly string[] AlsoBC = ["b", "c"];
    private static readonly string[] AlsoA = ["a"];
    private static readonly TimeSpan Wait = TimeSpan.FromSeconds(10);

    private sealed class Sink : IPageSink
    {
        private readonly List<string> _sent = [];
        public void Send(string json)
        {
            lock (_sent) { _sent.Add(json); }
        }

        public List<string> Sent { get { lock (_sent) { return [.. _sent]; } } }
    }

    private sealed class Terminals : ITeamTerminals
    {
        public List<MemberLaunch> Opened { get; } = [];
        public void Open(MemberLaunch launch) => Opened.Add(launch);
        public void Type(string pane, string text) { }
        public void Close(string pane) { }
    }

    private sealed class Git : ITeamGit
    {
        public string? CurrentBranch(string folder) => "main";
        public string StartTeamBranch(string repo, string teamBranch, string baseBranch) => repo;
        public string AddTaskWorktree(string repo, string branch, string teamBranch) => repo + "/" + branch;
        public string ReopenTaskWorktree(string repo, string branch) => repo + "/" + branch;
        public bool HasCommit(string folder, string commit, string older) => false;
        public TaskWork WorkOf(string landingFolder, string teamBranch, string commit) => new("", 0, new ChangeCount(0, 0, 0), []);
        public void RemoveWorktree(string repo, string folder) { }
        public bool RemoveLeftover(string folder) => false;
        public string? DeleteMergedBranch(string repo, string branch, string into) => "tip";
        public void MakeBranch(string repo, string branch, string at) { }
        public void DropBranchIfEmpty(string repo, string branch, string baseBranch) { }
        public bool IsUntouched(string folder) => true;
        public IReadOnlyList<string> ChangedPaths(string folder, string teamBranch, string commit) => [];
        public string? CommitOnBranch(string folder, string branch, string given) => given;
        public Task<LandOutcome> LandAsync(string landingFolder, string commit, string message, string check) => Task.FromResult(new LandOutcome(true, ""));
        public Task<string?> CheckAsync(string folder, string check) => Task.FromResult<string?>(null);
        public Task<string?> CheckStartAsync(string folder, string check, CancellationToken stop) => Task.FromResult<string?>(null);
    }

    private sealed class Quiet : ITeamView, ITeamTodo, ITeamBackgroundWork
    {
        public List<string> Log { get; } = [];
        public bool Runs(string pane, string? session) => false;
        public void RunChanged(TeamRun run) { }
        public void NeedsYou(TeamRun run, InboxItem item, bool again) { }
        public void StillAsks(string pane) { }
        public void SetSteps(string task, IReadOnlyList<RunTask> steps) { }
        public void Done(string task) { }
        public void InProgress(string task) => Log.Add($"progress {task}");
        public string Add(string owner, string title, string details)
        {
            Log.Add($"add {owner}|{title}|{details}");
            return "t1";
        }

        public void Release(string task) { }
    }

    private sealed class Teams : ITeamDefinitions
    {
        public IReadOnlyList<TeamDefinition> All() => BuiltInTeams.All;
        public TeamDefinition? Find(string id) => BuiltInTeams.All.FirstOrDefault(t => t.Id == id);
        public void Save(TeamDefinition team) { }
        public void Delete(string id) { }
    }

    private sealed class Runs : ITeamRuns
    {
        private readonly List<TeamRun> _runs = [];
        public IReadOnlyList<TeamRun> All() => _runs;
        public TeamRun? Find(string id) => _runs.FirstOrDefault(r => r.Id == id);
        public void Remove(string id) => _runs.RemoveAll(r => r.Id == id);
        public void Save(TeamRun run)
        {
            if (!_runs.Contains(run))
            {
                _runs.Add(run);
            }
        }
    }

    private readonly Sink _sink = new();
    private readonly Runs _runs = new();
    private readonly Quiet _quiet = new();
    private readonly TeamEngine _engine;
    private readonly MessageRouter _router = new(PageChannel.Json);

    public TeamStartWaysTests()
    {
        var teams = new Teams();
        _engine = new TeamEngine(teams, _runs, new Terminals(), new Git(), _quiet, _quiet, TimeProvider.System, null!, _quiet, new TeamFiles(), TeamDefaults.Ours);
        new TeamsHandler(new PageChannel(_sink), _engine, teams, NoMembers.Instance, TeamDefaults.Ours, TestChecks.None).Register(_router);
    }

    private void Page(object message) => _router.Dispatch(JsonSerializer.SerializeToElement(message, PageChannel.Json), null);

    /// <summary>The page's answer to its start (the route runs on another thread).</summary>
    private JsonElement Started(string requestId)
    {
        var until = DateTime.UtcNow + Wait;
        while (DateTime.UtcNow < until)
        {
            var found = _sink.Sent.Select(json => JsonElement.Parse(json))
                .Where(m => m.GetProperty(HostMessage.TypeProperty).GetString() == ToPage.TeamStarted.Type && m.GetProperty("requestId").GetString() == requestId)
                .Cast<JsonElement?>().FirstOrDefault();
            if (found is { } answer)
            {
                return answer;
            }
            Thread.Sleep(10);
        }
        throw new TimeoutException("No answer to the start.");
    }

    [Fact]
    public void The_start_page_sends_the_goal_title_tasks_folder_branch_and_check_and_the_run_keeps_them()
    {
        Page(new
        {
            type = FromPage.TeamStart.Type, requestId = "r1", teamId = BuiltInTeams.FullId, goal = "Task one:\nDetails\n\nWrite more", folder = "D:/repo",
            baseBranch = "dev", check = "npm test", show = true, todoTask = "a", todoOwner = "w1", workspace = "w1", alsoTasks = AlsoBC, todoTitle = "Task one",
        });

        var answer = Started("r1");
        Assert.Equal(JsonValueKind.Null, answer.GetProperty("error").ValueKind);
        var run = Assert.Single(_runs.All());
        Assert.Equal(run.Id, answer.GetProperty("run").GetString());
        Assert.Equal("Task one:\nDetails\n\nWrite more", run.Goal);
        Assert.Equal("Task one", run.Title);
        Assert.Equal("D:/repo", run.Folder);
        Assert.Equal("dev", run.BaseBranch);
        Assert.Equal("npm test", run.Check);
        Assert.True(run.ShowTerminals);
        Assert.Equal(new RunTodo("a", "w1"), run.Todo);
        Assert.Equal(["b", "c"], run.AlsoTodo);
        Assert.Equal("w1", run.Workspace);
        Assert.Equal(BuiltInTeams.FullId, run.TeamId);
    }

    [Fact]
    public void The_page_sends_files_with_null_and_empty_entries_and_the_run_keeps_only_real_paths_with_notes_for_the_rest()
    {
        var payload = JsonNode.Parse("""
            {"type":"team:start","requestId":"r9","teamId":"full-team","goal":"Do it","folder":"D:/repo","files":[null,"","D:/repo/gone.md"]}
            """)!;
        payload["teamId"] = BuiltInTeams.FullId;
        _router.Dispatch(JsonSerializer.SerializeToElement(payload, PageChannel.Json), null);

        var answer = Started("r9");
        Assert.Equal(JsonValueKind.Null, answer.GetProperty("error").ValueKind);
        var run = Assert.Single(_runs.All());
        Assert.Equal(["D:/repo/gone.md"], run.Files);
        Assert.Equal(3, run.Goal.Split("This file could not be read when the run started.").Length - 1);
        Assert.Contains("## (no path)", run.Goal);
        Assert.Equal("Do it", run.Asked);
    }

    [Fact]
    public void A_start_with_no_task_and_no_branch_runs_from_the_current_branch_with_no_To_do_task()
    {
        Page(new { type = FromPage.TeamStart.Type, requestId = "r2", teamId = BuiltInTeams.FullId, goal = "Do it", folder = "D:/repo" });

        Started("r2");
        var run = Assert.Single(_runs.All());
        Assert.Equal("main", run.BaseBranch);
        Assert.Null(run.Todo);
        Assert.Empty(run.AlsoTodo);
        Assert.Equal("", run.Title);
        Assert.False(run.ShowTerminals);
        Assert.Null(run.Workspace);
    }

    [Fact]
    public void A_refused_start_answers_why_and_starts_nothing()
    {
        Page(new { type = FromPage.TeamStart.Type, requestId = "r3", teamId = "nobody", goal = "Do it", folder = "D:/repo" });

        var answer = Started("r3");
        Assert.Equal("There's no such team.", answer.GetProperty("error").GetString());
        Assert.Empty(_runs.All());
    }

    [Fact]
    public void A_task_a_team_is_on_already_is_refused()
    {
        Page(new { type = FromPage.TeamStart.Type, requestId = "r4", teamId = BuiltInTeams.FullId, goal = "One", folder = "D:/repo", todoTask = "a", todoOwner = "w1" });
        Started("r4");
        Page(new { type = FromPage.TeamStart.Type, requestId = "r5", teamId = BuiltInTeams.FullId, goal = "Two", folder = "D:/repo", alsoTasks = AlsoA });

        Assert.Equal("A team is already on that task.", Started("r5").GetProperty("error").GetString());
        Assert.Single(_runs.All());
    }

    [Fact]
    public void An_agents_start_team_makes_a_run_that_asks_for_the_plan_with_a_To_do_task_in_its_terminals_list()
    {
        var reply = new TeamApi(_engine, TestChecks.None).Handle(new JsonObject
        {
            [ApiFields.Method] = ApiMethods.TeamStart, [ApiFields.From] = "pane7", [ApiFields.Team] = "full team",
            [ApiFields.Goal] = "Export pages", [ApiFields.Folder] = "D:/repo",
        });

        Assert.Null(reply.Error);
        var run = Assert.Single(_runs.All());
        Assert.Equal("Export pages", run.Goal);
        Assert.Equal("D:/repo", run.Folder);
        Assert.Equal("main", run.BaseBranch);
        Assert.Equal("", run.Check);
        Assert.False(run.ShowTerminals);
        Assert.True(run.Team.Asks.Plan);
        Assert.Equal(new RunTodo("t1", "pane7"), run.Todo);
        Assert.Contains("add pane7|Export pages|Export pages", _quiet.Log);
        Assert.Contains("Export pages", reply.Text);
    }

    [Fact]
    public void An_agents_start_without_a_goal_or_a_known_team_is_refused_and_leaves_no_task()
    {
        var api = new TeamApi(_engine, TestChecks.None);
        JsonObject Call(string team, string goal) => new()
        {
            [ApiFields.Method] = ApiMethods.TeamStart, [ApiFields.From] = "pane7", [ApiFields.Team] = team, [ApiFields.Goal] = goal, [ApiFields.Folder] = "D:/repo",
        };

        Assert.Contains("There's no team", api.Handle(Call("nobody", "x")).Error);
        Assert.Contains("Give the goal", api.Handle(Call(BuiltInTeams.FullId, "")).Error);
        Assert.Empty(_runs.All());
        Assert.Empty(_quiet.Log);
    }
}
