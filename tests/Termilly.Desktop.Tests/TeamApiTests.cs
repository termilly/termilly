using System.Text.Json.Nodes;
using Termilly.Desktop.Teams;
using Termilly.Shared;

namespace Termilly.Desktop.Tests;

/// <summary>The team tools' calls as agents send them: a plan as a list or as JSON text, numbers as numbers or "#2".</summary>
public sealed class TeamApiTests
{
    private sealed class NoTerminals : ITeamTerminals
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
        public bool Runs(string pane, string? session) => false;
        public void RunChanged(TeamRun run) { }
        public void NeedsYou(TeamRun run, InboxItem item, bool again) { }
        public void StillAsks(string pane) { }
        public void SetSteps(string task, IReadOnlyList<RunTask> steps) { }
        public void Done(string task) { }
        public void InProgress(string task) { }
        public string Add(string owner, string title, string details) => "t1";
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

    private sealed class Files : ITeamFiles
    {
        public string? Read(string path) => path == "D:/repo/spec.md" ? "Spec" : null;
    }

    private readonly TeamEngine _engine;
    private readonly TeamApi _api;
    private readonly TeamRun _run;

    public TeamApiTests()
    {
        var quiet = new Quiet();
        _engine = new TeamEngine(new Teams(), new Runs(), new NoTerminals(), new Git(), quiet, quiet, TimeProvider.System, null!, quiet, new Files(), TeamDefaults.Ours);
        _api = new TeamApi(_engine, TestChecks.None);
        _run = _engine.Start(new RunStart(BuiltInTeams.FullId, "Export pages", "D:/repo", "", "", false, null));
        _engine.MemberOpened(_run.Id, "orchestrator", "p1");
    }

    private TeamApi.Reply Call(string method, JsonObject args)
    {
        args[ApiFields.Method] = method;
        args[ApiFields.From] = "p1";
        return _api.Handle(args);
    }

    private TeamRun StartedBy(JsonObject args)
    {
        args[ApiFields.Team] = BuiltInTeams.FullId;
        args[ApiFields.Folder] = "D:/repo";
        var reply = Call(ApiMethods.TeamStart, args);
        Assert.Null(reply.Error);
        return _engine.Runs()[^1];
    }

    [Fact]
    public void Start_team_takes_files_as_a_list_or_as_JSON_text_and_without_them_changes_nothing()
    {
        var listed = StartedBy(new JsonObject { [ApiFields.Goal] = "Listed", [ApiFields.Files] = new JsonArray("D:/repo/spec.md") });
        Assert.Equal(["D:/repo/spec.md"], listed.Files);
        Assert.Contains("## spec.md\n\nSpec", listed.Goal);

        var texted = StartedBy(new JsonObject { [ApiFields.Goal] = "Texted", [ApiFields.Files] = """["D:/repo/spec.md","D:/repo/gone.md"]""" });
        Assert.Equal(2, texted.Files.Count);
        Assert.Contains("## gone.md\n\nThis file could not be read when the run started.", texted.Goal);

        var plain = StartedBy(new JsonObject { [ApiFields.Goal] = "Plain" });
        Assert.Equal("Plain", plain.Goal);
        Assert.Empty(plain.Files);
    }

    [Fact]
    public void A_plan_comes_as_a_list_with_numbers_after()
    {
        var reply = Call(ApiMethods.TeamPlan, new JsonObject
        {
            [ApiFields.Plan] = new JsonArray(
                new JsonObject { [ApiFields.Title] = "Writer" },
                new JsonObject { [ApiFields.Title] = "Menu", [ApiFields.After] = new JsonArray(1), [ApiFields.Design] = true }),
        });

        Assert.Null(reply.Error);
        Assert.Equal([1], _run.Tasks[1].After);
        Assert.Equal(TeamRoles.Designer, _run.Tasks[1].Role);
    }

    [Fact]
    public void A_plan_comes_as_JSON_text_with_after_as_text()
    {
        var reply = Call(ApiMethods.TeamPlan, new JsonObject { [ApiFields.Plan] = """[{"title":"Writer"},{"title":"All","after":"#1"}]""" });

        Assert.Null(reply.Error);
        Assert.Equal(["Writer", "All"], _run.Tasks.Select(t => t.Title));
        Assert.Equal([1], _run.Tasks[1].After);
    }

    [Fact]
    public void A_plans_who_is_read_and_an_unknown_one_refused()
    {
        var reply = Call(ApiMethods.TeamPlan, new JsonObject { [ApiFields.Plan] = new JsonArray(new JsonObject { [ApiFields.Title] = "Guide", [ApiFields.Who] = "Poet" }) });

        Assert.Equal("\"Poet\" can't be given a task. who is one of: Builder.", reply.Error);
    }

    [Fact]
    public void A_plan_with_no_extras_is_answered_and_kept_as_today()
    {
        var reply = Call(ApiMethods.TeamPlan, new JsonObject { [ApiFields.Plan] = new JsonArray(new JsonObject { [ApiFields.Title] = "Writer" }) });

        Assert.Equal(new TeamApi.Reply("The plan is with the user. Wait: Termilly tells you when it's approved or what they ask.", null), reply);
        var task = Assert.Single(_run.Tasks);
        Assert.Equal((1, "Writer", "", "", TeamRoles.Builder), (task.Number, task.Title, task.Details, task.DoneWhen, task.Role));
        Assert.Empty(task.After);
        Assert.Empty(task.Files);
        Assert.Equal(("", ""), (_run.PlanNote, _run.PlanShort));
        Assert.Empty(_run.PlanLeftOut);
        Assert.Empty(_run.PlanQuestions);
    }

    [Fact]
    public void A_refused_call_says_why_and_an_unknown_terminal_is_no_member()
    {
        Assert.Contains("list of tasks", Call(ApiMethods.TeamPlan, new JsonObject { [ApiFields.Plan] = "nonsense" }).Error);
        var stranger = _api.Handle(new JsonObject { [ApiFields.Method] = ApiMethods.TeamBoard, [ApiFields.From] = "p9" });
        Assert.Contains("isn't a member", stranger.Error);
        Assert.Contains("Export pages", Call(ApiMethods.TeamBoard, []).Text);
    }

    [Fact]
    public void Summarize_goal_keeps_the_line()
    {
        Assert.Null(Call(ApiMethods.TeamGoalLine, new JsonObject { [ApiFields.Summary] = "Pages export" }).Error);
        Assert.Equal("Pages export", _run.GoalLine);
    }

    [Fact]
    public void Looks_done_takes_whether_the_goal_is_met_a_sentence_per_task_and_what_was_noticed()
    {
        var said = TeamApi.SummaryOf(new JsonObject
        {
            [ApiFields.Summary] = "Pages export as Markdown",
            [ApiFields.Met] = false,
            [ApiFields.Tasks] = new JsonArray(new JsonObject { [ApiFields.Number] = 2, [ApiFields.Says] = "The menu has Save as Markdown." }),
            [ApiFields.Noticed] = """["Pictures aren't copied."]""",
        });

        Assert.Equal("Pages export as Markdown", said.Text);
        Assert.False(said.Met);
        Assert.Equal([new TaskNote(2, "The menu has Save as Markdown.")], said.Tasks);
        Assert.Equal(["Pictures aren't copied."], said.Noticed);
        Assert.True(TeamApi.SummaryOf(new JsonObject { [ApiFields.Summary] = "Done" }).Met); // met unless it says not
    }

    [Fact]
    public void A_plan_takes_done_when_and_files_per_task_what_is_left_out_and_questions()
    {
        var reply = Call(ApiMethods.TeamPlan, new JsonObject
        {
            [ApiFields.Plan] = new JsonArray(new JsonObject { [ApiFields.Title] = "Writer", [ApiFields.DoneWhen] = "A test passes", [ApiFields.Files] = "js/a.js, js/b.js" }),
            [ApiFields.Note] = "One writer",
            [ApiFields.Short] = "Short of it",
            [ApiFields.LeftOut] = """["Pictures"]""",
            [ApiFields.Questions] = new JsonArray(new JsonObject { [ApiFields.Question] = "Which folder?", [ApiFields.Choices] = new JsonArray("Ask", "Last"), [ApiFields.Recommended] = "Last" }, "Dark mode too?"),
        });

        Assert.Null(reply.Error);
        Assert.Equal("A test passes", _run.Tasks[0].DoneWhen);
        Assert.Equal(["js/a.js", "js/b.js"], _run.Tasks[0].Files);
        Assert.Equal(["Pictures"], _run.PlanLeftOut);
        Assert.Equal("Short of it", _run.PlanShort);
        Assert.Equal(["Which folder?", "Dark mode too?"], _run.PlanQuestions.Select(q => q.Question));
        Assert.Equal("Last", _run.PlanQuestions[0].Recommended);
        Assert.Equal(["Ask", "Last"], _run.PlanQuestions[0].Choices);
    }

    [Fact]
    public void A_builders_choices_and_the_Orchestrators_come_whole_even_with_commas_in_them()
    {
        Call(ApiMethods.TeamPlan, new JsonObject { [ApiFields.Plan] = new JsonArray(new JsonObject { [ApiFields.Title] = "Writer" }) });
        _engine.ApprovePlan(_run.Id);
        _engine.MemberOpened(_run.Id, "b1", "p2");
        string[] choices = ["Save next to the page, as page.md", "Ask for a folder, every time"];

        var reply = _api.Handle(new JsonObject
        {
            [ApiFields.Method] = ApiMethods.TeamReport, [ApiFields.From] = "p2", [ApiFields.Outcome] = TeamEngine.Outcomes.Blocked,
            [ApiFields.Question] = "Where should it save?", [ApiFields.Choices] = new JsonArray([.. choices.Select(c => JsonValue.Create(c))]),
            [ApiFields.Recommended] = choices[1],
        });
        Assert.Null(reply.Error);
        Assert.Equal(choices, _run.Inbox.Single(i => i.Answer is null).Choices);

        Call(ApiMethods.TeamPass, new JsonObject
        {
            [ApiFields.Number] = 1, [ApiFields.Question] = "Where should the export save?",
            [ApiFields.Choices] = """["In the page's folder, next to it", "Somewhere else, picked each time"]""",
        });
        Assert.Equal(["In the page's folder, next to it", "Somewhere else, picked each time"], _run.Inbox.Single(i => i.Answer is null).Choices);
    }
}
