using System.IO;
using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>A team run end to end, with fake terminals, git and clock: who starts when, what's typed where, what waits on you.</summary>
public sealed partial class TeamEngineTests
{
    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2026, 11, 29, 10, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class Terminals : ITeamTerminals
    {
        public List<MemberLaunch> Opened { get; } = [];
        public List<(string Pane, string Text)> Typed { get; } = [];
        public List<string> Closed { get; } = [];
        public void Open(MemberLaunch launch) => Opened.Add(launch);
        public void Type(string pane, string text) => Typed.Add((pane, text));
        public void Close(string pane) => Closed.Add(pane);
    }

    private sealed class Git : ITeamGit
    {
        public List<string> Worktrees { get; } = [];
        public List<string> Removed { get; } = [];
        /// <summary>Folders Close the run (or a restart) asked to delete if their worktree left them behind empty.</summary>
        public List<string> Leftovers { get; } = [];
        public List<string> Landed { get; } = [];
        public List<string> Dropped { get; } = [];
        public void DropBranchIfEmpty(string repo, string branch, string baseBranch) => Dropped.Add(branch);
        /// <summary>Worktrees with files git didn't put there.</summary>
        public List<string> Touched { get; } = [];
        public bool IsUntouched(string folder) => !Touched.Contains(folder);
        public LandOutcome Next { get; set; } = new(true, "");
        /// <summary>A landing waits on this, when set; a test lets it go.</summary>
        public TaskCompletionSource<LandOutcome>? Hold { get; set; }
        public Exception? Throws { get; set; }
        public string? CurrentBranch(string folder) => "main";
        public string StartTeamBranch(string repo, string teamBranch, string baseBranch) => repo + ".worktrees/landing";
        /// <summary>Making a task's worktree fails with this, when set.</summary>
        public Exception? AddThrows { get; set; }
        public string AddTaskWorktree(string repo, string branch, string teamBranch)
        {
            if (AddThrows is { } e)
            {
                throw e;
            }
            Worktrees.Add(branch);
            return $"{repo}.worktrees/{branch.Replace('/', '-')}";
        }
        /// <summary>What a task's branch changed; null: git can't say.</summary>
        public TaskWork? Work { get; set; } = new("base1", 2, new ChangeCount(1, 5, 1), [new TaskFile("a.js", 5, 1)]);
        public TaskWork WorkOf(string landingFolder, string teamBranch, string commit) => Work ?? throw new IOException("bad object");
        /// <summary>Commits with another in their history, each "commit has older".</summary>
        public HashSet<string> Has { get; } = [];
        public bool HasCommit(string folder, string commit, string older) => Has.Contains($"{commit} has {older}");
        public List<string> Reopened { get; } = [];
        public Exception? ReopenThrows { get; set; }
        public string ReopenTaskWorktree(string repo, string branch)
        {
            if (ReopenThrows is { } e)
            {
                throw e;
            }
            Reopened.Add(branch);
            return $"{repo}.worktrees/{branch.Replace('/', '-')}";
        }
        /// <summary>Removing a task's folder fails with this, when set (Windows: a terminal still sits in it).</summary>
        public Exception? RemoveThrows { get; set; }
        public void RemoveWorktree(string repo, string folder)
        {
            if (RemoveThrows is { } e)
            {
                throw e;
            }
            Removed.Add(folder);
        }
        /// <summary>Leftover folders still in use (a terminal still in them): they stay.</summary>
        public HashSet<string> InUse { get; } = [];
        public bool RemoveLeftover(string folder)
        {
            if (RemoveThrows is { } e)
            {
                throw e;
            }
            Leftovers.Add(folder);
            return InUse.Contains(folder);
        }
        /// <summary>Branches deleted, each "branch into the branch it was merged into".</summary>
        public List<string> DeletedBranches { get; } = [];
        /// <summary>Branches with work that isn't merged: they stay.</summary>
        public HashSet<string> Unmerged { get; } = [];
        /// <summary>The deleted branch's tip, as the fake gives it: "tip of" the branch.</summary>
        public string? DeleteMergedBranch(string repo, string branch, string into)
        {
            if (Unmerged.Contains(branch))
            {
                return null;
            }
            DeletedBranches.Add($"{branch} into {into}");
            return $"tip of {branch}";
        }
        public List<string> MadeBranches { get; } = [];
        public Exception? MakeThrows { get; set; }
        public void MakeBranch(string repo, string branch, string at)
        {
            if (MakeThrows is { } e)
            {
                throw e;
            }
            MadeBranches.Add($"{branch} at {at}");
        }
        /// <summary>The files a reported commit changes, by its hash; unset: none.</summary>
        public Func<string, IReadOnlyList<string>> Changed { get; set; } = _ => [];
        public IReadOnlyList<string> ChangedPaths(string folder, string teamBranch, string commit) => Changed(commit);
        /// <summary>Hashes are commits on the branch (a fake full id: the given one doubled); anything else isn't.</summary>
        public string? CommitOnBranch(string folder, string branch, string given) => given.All(Uri.IsHexDigit) && given.Length >= 7 ? given : null;
        public Task<LandOutcome> LandAsync(string landingFolder, string commit, string message, string check)
        {
            Landed.Add(commit);
            return Throws is { } e ? Task.FromException<LandOutcome>(e) : Hold?.Task ?? Task.FromResult(Next);
        }
        /// <summary>What the check says when it fails; null: it passes.</summary>
        public string? CheckSays { get; set; }
        public List<string> Checked { get; } = [];
        /// <summary>What the check on the starting branch says when it fails; null: it passes.</summary>
        public string? StartSays { get; set; }
        /// <summary>That check waits on this, when set; a test lets it go.</summary>
        public TaskCompletionSource<string?>? HoldStart { get; set; }
        /// <summary>Each run of it: what, and where.</summary>
        public List<string> StartChecked { get; } = [];
        public CancellationToken StartStop { get; private set; }
        public Task<string?> CheckStartAsync(string folder, string check, CancellationToken stop)
        {
            StartChecked.Add($"{check} in {folder}");
            StartStop = stop;
            return HoldStart?.Task.WaitAsync(stop) ?? Task.FromResult(StartSays);
        }
        public Task<string?> CheckAsync(string folder, string check)
        {
            Checked.Add($"{check} in {folder}");
            return Task.FromResult(CheckSays);
        }
    }

    private sealed class View : ITeamView
    {
        public List<InboxItem> Asked { get; } = [];
        /// <summary>How many times the page was told a run changed.</summary>
        public int Changes { get; private set; }
        public void RunChanged(TeamRun run) => Changes++;
        public void NeedsYou(TeamRun run, InboxItem item, bool again) => (again ? AskedAgain : Asked).Add(item);
        /// <summary>What you were told of again, after no answer.</summary>
        public List<InboxItem> AskedAgain { get; } = [];
        /// <summary>The terminals whose agents were said to wait for you still.</summary>
        public List<string> StillAsking { get; } = [];
        public void StillAsks(string pane) => StillAsking.Add(pane);
    }

    private sealed class Todo : ITeamTodo
    {
        public List<string> Log { get; } = [];
        /// <summary>Which task each call was for: "progress todo1", "done todo1".</summary>
        public List<string> ByTask { get; } = [];
        public void SetSteps(string task, IReadOnlyList<RunTask> steps) => Log.Add($"steps {steps.Count}");
        public void Done(string task)
        {
            Log.Add("done");
            ByTask.Add($"done {task}");
        }
        public void InProgress(string task)
        {
            Log.Add("progress");
            ByTask.Add($"progress {task}");
        }
        public string Add(string owner, string title, string details)
        {
            Log.Add($"add {owner}: {title}");
            return "new-task";
        }
        public void Release(string task)
        {
            Log.Add("release");
            ByTask.Add($"release {task}");
        }
    }

    private sealed class Teams : ITeamDefinitions
    {
        /// <summary>Teams of your own, besides the built-in ones.</summary>
        public List<TeamDefinition> Mine { get; } = [];
        public IReadOnlyList<TeamDefinition> All() => [.. BuiltInTeams.All, .. Mine];
        public TeamDefinition? Find(string id) => All().FirstOrDefault(t => t.Id == id);
        public void Save(TeamDefinition team) { }
        public void Delete(string id) { }
    }

    private sealed class Runs : ITeamRuns
    {
        private readonly List<TeamRun> _runs = [];
        public IReadOnlyList<TeamRun> All() => _runs;
        public TeamRun? Find(string id) => _runs.FirstOrDefault(r => r.Id == id);
        public void Remove(string id) => _runs.RemoveAll(r => r.Id == id);
        /// <summary>Writing fails while set (a full disk, say).</summary>
        public bool Fails { get; set; }
        public void Save(TeamRun run)
        {
            if (Fails)
            {
                throw new IOException("The disk is full.");
            }
            if (!_runs.Contains(run))
            {
                _runs.Add(run);
            }
        }
    }

    /// <summary>The panes whose agent has a background command running.</summary>
    private sealed class Background : ITeamBackgroundWork
    {
        /// <summary>Running commands, as "pane" (any session's) or "pane/session".</summary>
        public HashSet<string> Running { get; } = [];
        public bool Runs(string pane, string? session) =>
            Running.Contains(pane) || Running.Any(r => session is null ? r.StartsWith($"{pane}/", StringComparison.Ordinal) : r == $"{pane}/{session}");
    }

    private sealed class Files : ITeamFiles
    {
        /// <summary>The text of each file there is, by path; any other can't be read.</summary>
        public Dictionary<string, string> Texts { get; } = [];
        public string? Read(string path) => Texts.GetValueOrDefault(path);
    }

    private readonly Clock _clock = new();
    private readonly Files _files = new();
    private readonly Background _background = new();
    private readonly Terminals _terms = new();
    private readonly Git _git = new();
    private readonly View _view = new();
    private readonly Todo _todo = new();
    private readonly Runs _runs = new();
    private readonly TeamEngine _engine;

    private readonly Teams _teams = new();

    public TeamEngineTests() => _engine = new TeamEngine(_teams, _runs, _terms, _git, _view, _todo, _clock, _finish, _background, _files, TeamDefaults.Ours);

    private TeamRun Start(string team = BuiltInTeams.FullId) =>
        _engine.Start(new RunStart(team, "Notepad pages can be saved as Markdown files", "D:/repo", "", "npm run check", Show: false, new RunTodo("todo1", "w1")));

    /// <summary>The page opened the last launched member's terminal as this pane.</summary>
    private string Opened(TeamRun run, string pane)
    {
        var launch = _terms.Opened[^1];
        _engine.MemberOpened(run.Id, launch.Member, pane);
        return pane;
    }

    private TeamRun Planned()
    {
        var run = Start();
        var orch = Opened(run, "p-orch");
        _engine.ProposePlan(orch, [new("Export one page", "C# writer", [], false), new("Menu item", "", [], false), new("Export all", "", [1], false)], "");
        return run;
    }

    [Fact]
    public void A_deleted_run_is_gone_with_its_terminals_and_its_To_do_task_is_free_and_not_done()
    {
        var run = Start();
        var orch = Opened(run, "p-orch");

        _engine.Delete(run.Id);

        Assert.Empty(_engine.Runs());
        Assert.Contains(orch, _terms.Closed);
        Assert.DoesNotContain("done", _todo.Log);
        Assert.NotEqual(run.Id, Start().Id); // its To do task can be given to a new run
    }

    [Fact]
    public void A_terminal_that_opens_after_its_run_was_deleted_is_closed()
    {
        var run = Start();
        var member = _terms.Opened[^1].Member;
        _engine.Delete(run.Id);

        _engine.MemberOpened(run.Id, member, "p-late");

        Assert.Contains("p-late", _terms.Closed);
        Assert.Empty(_engine.Runs());
    }

    [Theory]
    [InlineData("", "---\ntitle: x\n---\n# Notepad export\n\nDo it.", "Notepad export")]
    [InlineData("", "#tag\r\n## Notepad export\r\n", "Notepad export")]
    [InlineData("", "# ...\nDo it.", "notepad-plan")]
    [InlineData("", "Do it, with no heading.", "notepad-plan")]
    [InlineData("", null, "notepad-plan")]
    [InlineData("Keep it short", "# Notepad export", "Keep it short")]
    public void A_run_is_named_by_what_you_wrote_else_by_its_first_files_heading_or_file_name(string written, string? text, string name)
    {
        const string file = "D:/repo/docs/notepad-plan.md";
        if (text is not null)
        {
            _files.Texts[file] = text;
        }

        var run = _engine.Start(new RunStart(BuiltInTeams.FullId, written, "D:/repo", "", "", Show: false, null, Files: [file]));

        Assert.Equal(name, run.Name);
        Assert.StartsWith($"team/{name.Replace(' ', '-').ToLowerInvariant()}-", run.TeamBranch);
    }

    [Theory]
    [InlineData("  Login fix ", "Login fix")]
    [InlineData("", "Prevent expired sessions from redirecting")]
    public void A_caption_names_the_run_and_its_branch_else_the_goal_does(string caption, string name)
    {
        var run = _engine.Start(new RunStart(BuiltInTeams.FullId, "Prevent expired sessions from redirecting.\nAnd test it", "D:/repo", "", "", Show: false, null, Caption: caption));

        Assert.Equal(name, run.Name);
        Assert.StartsWith($"team/{name.Replace(' ', '-').ToLowerInvariant()}-", run.TeamBranch);
        Assert.Equal("Prevent expired sessions from redirecting.\nAnd test it", run.Goal);
    }

    [Fact]
    public void A_run_starts_with_only_the_Orchestrator_hidden_in_the_repository()
    {
        var run = Start();

        var launch = Assert.Single(_terms.Opened);
        Assert.Equal("orchestrator", launch.Member);
        Assert.Equal("D:/repo", launch.Folder);
        Assert.False(launch.Shown);
        Assert.Contains("propose_plan", launch.Prompt);
        Assert.Equal(RunStates.Planning, run.State);
        Assert.StartsWith("team/notepad-pages-can-be-saved-as-markdown-files-", run.TeamBranch);
        Assert.Equal(["Orchestrator", "Builder 1", "Builder 2", "Reviewer", "Designer"], run.Members.Select(m => m.Name));
        Assert.Equal(["progress"], _todo.Log);
    }

    [Fact]
    public void The_plan_waits_for_your_OK_then_two_builders_start_in_their_own_worktrees()
    {
        var run = Planned();
        Assert.Equal(RunStates.PlanReady, run.State);
        Assert.Equal(InboxKinds.Plan, Assert.Single(_view.Asked).Kind);
        Assert.Contains("steps 3", _todo.Log);

        _engine.ApprovePlan(run.Id);

        Assert.Equal(3, _terms.Opened.Count);
        Assert.Equal(["b1", "b2"], _terms.Opened.Skip(1).Select(o => o.Member));
        Assert.Equal(2, _git.Worktrees.Count);
        Assert.Contains("#1: Export one page", _terms.Opened[1].Prompt);
        Assert.Equal([TeamTaskStates.Working, TeamTaskStates.Working, TeamTaskStates.Planned], run.Tasks.Select(t => t.State));
    }

    [Fact]
    public async Task A_task_is_reviewed_read_only_landed_on_your_word_and_the_next_one_starts()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.MemberOpened(run.Id, "b2", "p-b2");

        _engine.Report("p-b1", TeamEngine.Outcomes.Done, "3f9c2d1", "writer and tests", "");
        var review = _terms.Opened[^1];
        Assert.Equal("reviewer", review.Member);
        Assert.True(review.ReadOnly);
        Assert.Contains("3f9c2d1", review.Prompt);
        _engine.MemberOpened(run.Id, "reviewer", "p-rev");

        _engine.Review("p-rev", "3f9c2d1", approve: true, "");
        Assert.Equal(TeamTaskStates.Approved, run.Tasks[0].State);
        Assert.Equal(InboxKinds.Land, _view.Asked[^1].Kind);

        await _engine.LandAsync(run.Id, 1);

        Assert.Equal(TeamTaskStates.Landed, run.Tasks[0].State);
        Assert.Contains("p-b1", _terms.Closed);
        Assert.Single(_git.Removed);
        Assert.Equal(3, _todo.Log.Count(l => l == "steps 3")); // the plan, its approval, and the landing
        Assert.Equal(TeamTaskStates.Working, run.Tasks[2].State);
        Assert.Equal("b1", _terms.Opened[^1].Member);
    }

    [Fact]
    public void Sent_back_findings_are_typed_into_the_builder_when_its_turn_ends()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.AgentState("p-b1", "working", "s1", null);
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, "abc1234", "done", "");
        _engine.MemberOpened(run.Id, "reviewer", "p-rev");

        _engine.Review("p-rev", "abc1234", approve: false, "Esc must close it");
        Assert.DoesNotContain(_terms.Typed, t => t.Pane == "p-b1");

        _engine.AgentState("p-b1", "done", "s1", null);
        var typed = Assert.Single(_terms.Typed, t => t.Pane == "p-b1");
        Assert.Contains("Esc must close it", typed.Text);
        Assert.Equal(TeamTaskStates.Working, run.Tasks[0].State);
    }

    [Fact]
    public void A_question_goes_to_the_Orchestrator_first_and_to_you_after_ten_minutes()
    {
        var run = Planned();
        _engine.AgentState("p-orch", "done", "o1", null);
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b2", "p-b2");
        _view.Asked.Clear();

        _engine.Report("p-b2", TeamEngine.Outcomes.Blocked, "", "", "Where should it save?");
        Assert.Contains(_terms.Typed, t => t.Pane == "p-orch" && t.Text.Contains("Where should it save?"));
        Assert.Empty(_view.Asked);

        _clock.Now += TeamEngine.QuestionFallback;
        _engine.Tick();
        Assert.Equal(InboxKinds.Question, Assert.Single(_view.Asked).Kind);

        _engine.AgentState("p-b2", "done", "s2", null); // its turn ends on the question
        _engine.AnswerBuilder("p-orch", 2, "Ask every time");
        Assert.Contains(_terms.Typed, t => t.Pane == "p-b2" && t.Text.Contains("Ask every time"));
        Assert.Equal(TeamTaskStates.Working, run.Tasks[1].State);
    }

    [Fact]
    public void Calls_from_the_wrong_member_or_no_member_are_refused()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");

        Assert.Throws<TeamRuleException>(() => _engine.Review("p-b1", "abc1234", true, ""));
        Assert.Throws<TeamRuleException>(() => _engine.ProposePlan("p-b1", [new("x", "", [], false)], ""));
        Assert.Throws<TeamRuleException>(() => _engine.Board("p-stranger"));
        Assert.Contains("Builder 1", _engine.Board("p-b1"));
    }

    [Fact]
    public void Another_session_in_a_members_terminal_never_speaks_for_it()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.AgentState("p-b1", "working", "s1", null);
        _view.Asked.Clear();

        // What the builder runs (a test starting a fake agent, a nested claude) inherits its terminal and reports as it.
        _engine.AgentState("p-b1", "done", "nested", null);
        _engine.AgentState("p-b1", "working", "nested", null);
        _engine.AgentState("p-b1", "done", "nested", null);

        Assert.DoesNotContain(_terms.Typed, t => t.Pane == "p-b1");
        Assert.Empty(_view.Asked);
        Assert.Equal("s1", run.Members.Single(m => m.Id == "b1").Session);
    }

    [Fact]
    public void Another_sessions_cost_never_counts_against_the_team()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.AgentState("p-b1", "working", "s1", 0.5m);

        _engine.AgentState("p-b1", "", "nested", 3m);

        Assert.Equal(0.5m, run.Cost);
    }

    [Fact]
    public void An_agent_started_again_by_hand_after_the_member_ended_is_the_members()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.AgentState("p-b1", "working", "s1", null);
        _engine.AgentState("p-b1", "exited", "s1", null);

        _engine.AgentState("p-b1", "working", "s2", null);

        Assert.Equal("s2", run.Members.Single(m => m.Id == "b1").Session);
        Assert.Equal(MemberStates.Working, run.Members.Single(m => m.Id == "b1").State);
    }

    [Fact]
    public void After_the_member_ended_another_sessions_cost_alone_never_counts()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.AgentState("p-b1", "working", "s1", 1m);
        _engine.AgentState("p-b1", "exited", "s1", null);

        _engine.AgentState("p-b1", "", "nested", 3m);

        Assert.Equal(1m, run.Cost);
        Assert.Equal("s1", run.Members.Single(m => m.Id == "b1").Session);
    }

    [Fact]
    public void A_new_sessions_cost_counts_from_nothing()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.AgentState("p-b1", "working", "s1", 2m);

        _engine.SessionReplaced("p-b1", "s2");
        _engine.AgentState("p-b1", "", "s2", 0.5m);

        Assert.Equal(2.5m, run.Cost);
    }

    [Fact]
    public void A_members_own_clear_moves_it_to_its_new_session()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.AgentState("p-b1", "working", "s1", null);

        _engine.SessionReplaced("p-b1", "s2");
        _engine.AgentState("p-b1", "done", "s2", null);

        Assert.Contains(_terms.Typed, t => t.Pane == "p-b1" && t.Text.Contains("report_task"));
        Assert.Equal("s2", run.Members.Single(m => m.Id == "b1").Session);
    }

    [Fact]
    public void A_builder_that_stops_without_a_report_is_reminded_once_then_you_are_asked()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _view.Asked.Clear();

        _engine.AgentState("p-b1", "done", "s1", null);
        Assert.Contains(_terms.Typed, t => t.Pane == "p-b1" && t.Text.Contains("report_task"));
        _engine.AgentState("p-b1", "working", "s1", null);
        _engine.AgentState("p-b1", "done", "s1", null);

        Assert.Equal(InboxKinds.NoReport, Assert.Single(_view.Asked).Kind);
    }

    [Fact]
    public void A_builder_whose_turn_ends_while_its_background_command_runs_is_left_to_wait()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _view.Asked.Clear();
        _background.Running.Add("p-b1");

        _engine.AgentState("p-b1", "done", "s1", null);
        _engine.AgentState("p-b1", "working", "s1", null);
        _engine.AgentState("p-b1", "done", "s1", null);
        _clock.Now += TeamEngine.RemindAfter - TimeSpan.FromSeconds(1);
        _engine.Tick();

        Assert.DoesNotContain(_terms.Typed, t => t.Pane == "p-b1" && t.Text.Contains("report_task"));
        Assert.Empty(_view.Asked);
    }

    [Fact]
    public void A_builder_that_doesnt_wake_after_its_background_command_ended_is_reminded()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _background.Running.Add("p-b1");
        _engine.AgentState("p-b1", "done", "s1", null);

        _background.Running.Clear();
        _engine.Tick();
        Assert.DoesNotContain(_terms.Typed, t => t.Pane == "p-b1" && t.Text.Contains("report_task")); // it may be waking now
        _clock.Now += TeamEngine.WakeAfterBackground;
        _engine.Tick();

        Assert.Contains(_terms.Typed, t => t.Pane == "p-b1" && t.Text.Contains("report_task"));
    }

    [Fact]
    public void Only_the_builders_own_sessions_background_command_keeps_it_waiting()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _background.Running.Add("p-b1/nested"); // an agent the builder started, in its terminal

        _engine.AgentState("p-b1", "done", "s1", null);

        Assert.Contains(_terms.Typed, t => t.Pane == "p-b1" && t.Text.Contains("report_task"));
    }

    [Fact]
    public void A_builder_in_a_new_terminal_waits_on_nothing_its_old_one_ran()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _background.Running.Add("p-b1");
        _engine.AgentState("p-b1", "done", "s1", null);

        _engine.MemberOpened(run.Id, "b1", "p-b1-again"); // after a restart
        _engine.AgentState("p-b1-again", "working", "s1", null);
        _clock.Now += TeamEngine.WakeAfterBackground;
        _engine.Tick();
        _engine.Tick();

        Assert.False(run.Members.Single(m => m.Id == "b1").WaitsOnBackground);
        Assert.DoesNotContain(_terms.Typed, t => t.Text.Contains("report_task"));
    }

    [Fact]
    public void A_builder_that_wakes_after_its_background_command_is_reminded_only_when_that_turn_ends()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _background.Running.Add("p-b1");
        _engine.AgentState("p-b1", "done", "s1", null);
        _background.Running.Clear();

        _engine.AgentState("p-b1", "working", "s1", null);
        _clock.Now += TeamEngine.WakeAfterBackground;
        _engine.Tick();
        Assert.DoesNotContain(_terms.Typed, t => t.Pane == "p-b1" && t.Text.Contains("report_task"));
        _engine.AgentState("p-b1", "done", "s1", null);

        Assert.Single(_terms.Typed, t => t.Pane == "p-b1" && t.Text.Contains("report_task"));
    }

    [Fact]
    public void Close_for_now_closes_the_terminals_and_resume_opens_their_sessions_again()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.AgentState("p-b1", "working", "sess-b1", null);
        _engine.AgentState("p-orch", "done", "sess-o", null);

        _engine.CloseForNow(run.Id);
        Assert.Equal(RunStates.Closed, run.State);
        Assert.Contains("p-b1", _terms.Closed);
        Assert.Contains("p-orch", _terms.Closed);

        _terms.Opened.Clear();
        _engine.Resume(run.Id);
        Assert.Equal(RunStates.Running, run.State);
        Assert.Contains(_terms.Opened, o => o.Member == "b1" && o.Resume == "sess-b1");
        Assert.Contains(_terms.Opened, o => o.Member == "orchestrator" && o.Resume == "sess-o");
    }

    [Fact]
    public void After_a_restart_members_on_something_resume_and_the_rest_wait_for_work()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.AgentState("p-b1", "working", "sess-b1", null);
        _terms.Opened.Clear();

        _engine.AfterRestart();

        Assert.All(run.Members, m => Assert.Null(m.Pane));
        Assert.Contains(_terms.Opened, o => o.Member == "b1" && o.Resume == "sess-b1");
        // On #2 and never got a session: a new one, with its task's brief.
        Assert.Contains(_terms.Opened, o => o.Member == "b2" && o.Resume is null && o.Prompt.Contains("#2: Menu item"));
        Assert.DoesNotContain(_terms.Opened, o => o.Member == "reviewer");
    }

    [Fact]
    public void An_agent_starts_a_team_by_its_name_on_a_goal_in_its_folder_with_a_To_do_task_in_its_list()
    {
        var said = _engine.StartFromAgent("p-asker", "full team", "Export pages as Markdown", "D:/repo");

        Assert.Contains("Started Full team", said);
        Assert.Contains("add p-asker: Export pages as Markdown", _todo.Log);
        var run = Assert.Single(_engine.Runs());
        Assert.Equal(new RunTodo("new-task", "p-asker"), run.Todo);
        Assert.Throws<TeamRuleException>(() => _engine.StartFromAgent("p-asker", "Dream team", "x", "D:/repo"));
        Assert.Contains("Quick fix (id quick-fix)", _engine.TeamList());
    }

    [Fact]
    public void A_report_must_name_a_commit_on_the_task_branch()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");

        var refused = Assert.Throws<TeamRuleException>(() => _engine.Report("p-b1", TeamEngine.Outcomes.Done, "team/x-1", "done", ""));
        Assert.Contains("isn't a commit on your branch", refused.Message);
        Assert.Equal(TeamTaskStates.Working, run.Tasks[0].State);
    }

    [Fact]
    public async Task A_landing_that_cannot_be_undone_pauses_the_run_and_asks_you()
    {
        var run = Approved();
        _git.Next = new LandOutcome(false, "reset failed", Stuck: true);

        await _engine.LandAsync(run.Id, 1);

        Assert.Equal(RunStates.Paused, run.State);
        Assert.Equal(InboxKinds.Stuck, _view.Asked[^1].Kind);
    }

    [Fact]
    public async Task While_the_team_branch_is_stuck_nothing_lands_until_you_say_go_on()
    {
        var run = Approved();
        _engine.Report("p-b2", TeamEngine.Outcomes.Done, "bbb2222", "done", "");
        _engine.MemberOpened(run.Id, "reviewer", "p-rev2");
        _engine.Review("p-rev2", "bbb2222", true, "");
        _git.Hold = new TaskCompletionSource<LandOutcome>();
        var first = _engine.LandAsync(run.Id, 1);
        var second = _engine.LandAsync(run.Id, 2); // waits behind the first

        _git.Hold.SetResult(new LandOutcome(false, "reset failed", Stuck: true));
        await Task.WhenAll(first, second);

        Assert.Equal(["3f9c2d1"], _git.Landed); // the second never merged on top
        Assert.Equal(TeamTaskStates.Approved, run.Tasks[1].State);
        Assert.Contains(run.Inbox, i => i.Kind == InboxKinds.Land && i.Task == 2 && i.Answer is null); // its Land card is back
        await Assert.ThrowsAsync<TeamRuleException>(() => _engine.LandAsync(run.Id, 2));
        _engine.Pause(run.Id, paused: false); // fixed by hand, then Go on
        _git.Hold = null;
        await _engine.LandAsync(run.Id, 2);
        Assert.Equal(TeamTaskStates.Landed, run.Tasks[1].State);
    }

    [Fact]
    public void A_failed_task_takes_its_open_question_with_it()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.Report("p-b1", TeamEngine.Outcomes.Blocked, "", "", "Which folder?");

        _engine.PaneClosed("p-b1");

        Assert.All(run.Inbox.Where(i => i.Kind == InboxKinds.Question), i => Assert.NotNull(i.Answer));
        Assert.DoesNotContain(run.Pending, p => p.Member == "b1");
    }

    [Fact]
    public void An_agent_started_Quick_fix_still_waits_for_your_OK_and_a_refused_start_leaves_no_task()
    {
        Assert.Throws<TeamRuleException>(() => _engine.StartFromAgent("p-asker", "quick fix", "Fix it", ""));
        Assert.DoesNotContain(_todo.Log, l => l.StartsWith("add", StringComparison.Ordinal));

        _engine.StartFromAgent("p-asker", "quick fix", "Fix the dot", "D:/repo");
        var run = Assert.Single(_engine.Runs());
        Assert.Equal(RunStates.PlanReady, run.State);
        Assert.Empty(_terms.Opened);
        Assert.Equal(new RunTodo("new-task", "p-asker"), run.Todo);
    }

    [Fact]
    public void A_second_run_on_the_same_To_do_task_is_refused()
    {
        Start();
        Assert.Throws<TeamRuleException>(() => Start());
    }

    [Fact]
    public void Closing_a_builder_mid_task_fails_the_task_and_offers_Retry()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");

        _engine.PaneClosed("p-b1");

        Assert.Equal(TeamTaskStates.Failed, run.Tasks[0].State);
        Assert.Equal(InboxKinds.Failed, _view.Asked[^1].Kind);
        _terms.Opened.Clear();
        _engine.Retry(run.Id, 1);
        Assert.Contains(_terms.Opened, o => o.Member == "b1" && o.Prompt.Contains("#1: Export one page"));
        Assert.All(run.Inbox.Where(i => i.Kind == InboxKinds.Failed), i => Assert.NotNull(i.Answer));
    }

    [Fact]
    public void The_first_prompt_is_plain_text()
    {
        var run = _engine.Start(new RunStart(BuiltInTeams.FullId, "Goal\u001b[201~ with a paste end", "D:/repo", "", "", false, null));
        Assert.DoesNotContain(_terms.Opened[^1].Prompt, c => char.IsControl(c));
        Assert.Equal(RunStates.Planning, run.State);
    }

    [Fact]
    public void The_run_pauses_at_its_cost_limit_and_asks_you()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");

        _engine.AgentState("p-b1", "working", "s1", 9m);
        _engine.AgentState("p-orch", "working", "o1", 7m);

        Assert.Equal(RunStates.Paused, run.State);
        Assert.Equal(InboxKinds.Cost, _view.Asked[^1].Kind);
        Assert.Equal(16m, run.Cost);
    }

    [Fact]
    public void A_team_without_an_Orchestrator_starts_its_builder_on_the_goal_at_once()
    {
        var run = Start(BuiltInTeams.QuickFixId);

        var launch = Assert.Single(_terms.Opened);
        Assert.Equal("b1", launch.Member);
        Assert.Contains("Notepad pages can be saved", launch.Prompt);
        Assert.Equal(RunStates.Running, run.State);
    }

    [Fact]
    public void A_team_without_an_Orchestrator_has_one_builder_whatever_builders_at_once_says()
    {
        var quick = BuiltInTeams.All.First(t => t.Id == BuiltInTeams.QuickFixId);
        _teams.Mine.Add(quick with { Id = "mine", BuiltIn = false, BuildersAtOnce = 3 });

        var run = Start("mine");

        Assert.Equal(["b1"], run.Members.Where(m => m.Role == TeamRoles.Builder).Select(m => m.Id));
    }

    [Fact]
    public async Task A_landing_whose_check_fails_goes_back_to_its_builder_with_why()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.AgentState("p-b1", "done", "s1", null);
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, "abc1234", "done", "");
        _engine.MemberOpened(run.Id, "reviewer", "p-rev");
        _engine.Review("p-rev", "abc1234", true, "");
        _git.Next = new LandOutcome(false, "npm run check failed: 2 tests");

        await _engine.LandAsync(run.Id, 1);

        Assert.Contains(_terms.Typed, t => t.Pane == "p-b1" && t.Text.Contains("2 tests"));
        // Back with its builder, who fixes it and reports the new commit: it's reviewed again.
        Assert.Equal(TeamTaskStates.Working, run.Tasks[0].State);
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, "def5678", "fixed", "");
        Assert.Equal(TeamTaskStates.InReview, run.Tasks[0].State);
    }

    /// <summary>Planned, approved, #1 reported at a commit and approved by the Reviewer: waiting for Land.</summary>
    private TeamRun Approved(string commit = "3f9c2d1")
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.MemberOpened(run.Id, "b2", "p-b2");
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, commit, "done", "");
        _engine.MemberOpened(run.Id, "reviewer", "p-rev");
        _engine.Review("p-rev", commit, true, "");
        return run;
    }

    [Fact]
    public async Task A_task_whose_folder_cannot_be_removed_still_lands_and_the_next_one_starts()
    {
        var run = Approved();
        _git.RemoveThrows = new IOException("the folder is in use");

        await _engine.LandAsync(run.Id, 1);

        Assert.Equal(TeamTaskStates.Landed, run.Tasks[0].State);
        Assert.Equal(TeamTaskStates.Working, run.Tasks[2].State); // it waited on #1 only
    }

    [Fact]
    public async Task Landing_closes_the_terminal_of_the_Reviewer_that_is_done_so_the_folder_is_free()
    {
        var run = Approved();

        await _engine.LandAsync(run.Id, 1);

        Assert.Contains("p-rev", _terms.Closed);
        Assert.Null(run.Members.Single(m => m.Role == TeamRoles.Reviewer).Pane);
    }

    [Fact]
    public async Task Resume_starts_a_task_left_waiting_though_what_it_waited_on_has_landed()
    {
        var run = Approved();
        _engine.CloseForNow(run.Id);
        await _engine.LandAsync(run.Id, 1);
        run.Tasks[2].State = TeamTaskStates.Planned; // as a landing that broke off half-way left it

        _engine.Resume(run.Id);

        Assert.Equal(TeamTaskStates.Working, run.Tasks[2].State);
    }

    [Fact]
    public async Task A_restart_starts_a_task_left_waiting_though_what_it_waited_on_has_landed()
    {
        var run = Approved();
        await _engine.LandAsync(run.Id, 1);
        run.Tasks[2].State = TeamTaskStates.Planned; // as a landing that broke off half-way left it
        run.Tasks[2].Member = null;
        foreach (var member in run.Members.Where(m => m.Task == 3))
        {
            member.Task = null;
        }

        _engine.AfterRestart();

        Assert.Equal(TeamTaskStates.Working, run.Tasks[2].State);
    }

    [Fact]
    public void A_restart_in_the_middle_of_a_landing_asks_you_to_land_it_again()
    {
        var run = Approved();
        run.Tasks[0].State = TeamTaskStates.Landing; // Termilly closed while git was merging
        var asked = _view.Asked.Count;

        _engine.AfterRestart();

        Assert.Equal(TeamTaskStates.Approved, run.Tasks[0].State);
        Assert.Equal(InboxKinds.Land, _view.Asked[^1].Kind);
        Assert.True(_view.Asked.Count > asked);
    }

    [Fact]
    public async Task Land_merges_the_reviewed_commit_not_the_branch_tip()
    {
        var run = Approved("3f9c2d1aa");
        await _engine.LandAsync(run.Id, 1);
        Assert.Equal(["3f9c2d1aa"], _git.Landed);
    }

    [Fact]
    public async Task Two_landings_in_a_run_go_one_at_a_time()
    {
        var run = Approved();
        _engine.Report("p-b2", TeamEngine.Outcomes.Done, "bbb2222", "done", "");
        _engine.MemberOpened(run.Id, "reviewer", "p-rev2");
        _engine.Review("p-rev2", "bbb2222", true, "");
        _git.Hold = new TaskCompletionSource<LandOutcome>();

        var first = _engine.LandAsync(run.Id, 1);
        var second = _engine.LandAsync(run.Id, 2);
        await Task.Delay(50);
        Assert.Single(_git.Landed); // the second waits for the first's merge and check

        _git.Hold.SetResult(new LandOutcome(true, ""));
        await Task.WhenAll(first, second);
        Assert.Equal(["3f9c2d1", "bbb2222"], _git.Landed);
    }

    [Fact]
    public async Task A_landing_that_fails_outright_goes_back_to_its_builder_instead_of_hanging()
    {
        var run = Approved();
        _git.Throws = new IOException("git crashed");

        await _engine.LandAsync(run.Id, 1);

        Assert.Equal(TeamTaskStates.Working, run.Tasks[0].State);
        Assert.Contains("git crashed", run.Tasks[0].Findings);
    }

    [Fact]
    public void Text_typed_into_a_member_has_no_control_characters()
    {
        var run = Planned();
        _engine.AgentState("p-orch", "done", "o1", null);
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");

        _engine.Post("p-b1", "Orchestrator", "done\u001b[201~\rrm -rf ~");

        var typed = Assert.Single(_terms.Typed, t => t.Pane == "p-orch");
        Assert.DoesNotContain(typed.Text, c => char.IsControl(c));
    }

    [Fact]
    public void A_design_waiting_for_your_pick_is_not_given_to_the_Reviewer()
    {
        var run = Start();
        var orch = Opened(run, "p-orch");
        _engine.ProposePlan(orch, [new("Mock-ups", "", [], true), new("Writer", "", [], false)], "");
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "designer", "p-design");
        _engine.MemberOpened(run.Id, "b1", "p-b1");

        _engine.Report("p-design", TeamEngine.Outcomes.Done, "ddd1111", "three mock-ups", "");
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, "bbb2222", "writer", "");

        Assert.Equal(TeamTaskStates.InReview, run.Tasks[0].State);
        Assert.Contains("#2", _terms.Opened.Last(o => o.Member == "reviewer").Prompt);
        Assert.DoesNotContain(_terms.Opened, o => o.Member == "reviewer" && o.Prompt.Contains("#1"));
    }

    [Fact]
    public void Resume_starts_again_a_member_closed_before_its_session_began()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1"); // no hook yet: no session
        _engine.CloseForNow(run.Id);
        _terms.Opened.Clear();

        _engine.Resume(run.Id);

        Assert.Contains(_terms.Opened, o => o.Member == "b1" && o.Resume is null && o.Prompt.Contains("#1: Export one page"));
    }

    [Fact]
    public async Task A_fresh_session_in_a_reused_slot_counts_its_own_cost()
    {
        var run = Approved();
        _engine.AgentState("p-b1", "working", "s1", 9m);
        await _engine.LandAsync(run.Id, 1); // b1 starts #3 in a fresh session
        _engine.MemberOpened(run.Id, "b1", "p-b1b");

        _engine.AgentState("p-b1b", "working", "s2", 2m);

        Assert.Equal(11m, run.Cost);
    }

    [Fact]
    public async Task Every_task_landed_tells_the_Orchestrator_and_its_word_asks_you_to_close_the_goal()
    {
        var run = Start();
        var orch = Opened(run, "p-orch");
        _engine.ProposePlan(orch, [new("Only task", "", [], false)], "");
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, "abc1234", "done", "");
        _engine.MemberOpened(run.Id, "reviewer", "p-rev");
        _engine.Review("p-rev", "abc1234", true, "");
        await _engine.LandAsync(run.Id, 1);

        _engine.Done(orch, "Export works on all three platforms");
        Assert.Equal(InboxKinds.Goal, _view.Asked[^1].Kind);
        _engine.CloseGoal(run.Id);

        Assert.Equal(RunStates.Done, run.State);
        Assert.Contains("done", _todo.Log);
    }

    [Fact]
    public void A_run_keeps_the_workspace_it_was_started_in()
    {
        var run = _engine.Start(new RunStart(BuiltInTeams.FullId, "Export pages", "D:/repo", "", "", false, new RunTodo("todo1", "w1"), Workspace: "w1"));

        Assert.Equal("w1", run.Workspace);
    }

    [Fact]
    public void A_run_keeps_its_To_do_title_word_for_word()
    {
        var run = _engine.Start(new RunStart(BuiltInTeams.FullId, "Ask first:\nThen export", "D:/repo", "", "", false, new RunTodo("todo1", "w1"), Title: "Ask first:"));

        Assert.Equal("Ask first:", run.Title);
        Assert.Equal("Ask first", run.Name);
    }

    [Fact]
    public void A_run_with_no_workspace_can_be_given_one()
    {
        var run = _engine.Start(new RunStart(BuiltInTeams.FullId, "Export pages", "D:/repo", "", "", false, null));
        Assert.Null(run.Workspace);

        _engine.MoveTo(run.Id, "w2");

        Assert.Equal("w2", run.Workspace);
    }

    [Fact]
    public void The_other_To_do_tasks_picked_for_a_run_go_in_progress_with_it_and_are_done_when_its_goal_is_closed()
    {
        var run = _engine.Start(new RunStart(BuiltInTeams.FullId, "Export pages", "D:/repo", "", "", false, new RunTodo("todo1", "w1"), Also: ["todo2", "todo3"]));

        Assert.Equal(["progress todo1", "progress todo2", "progress todo3"], _todo.ByTask);
        _engine.CloseGoal(run.Id);

        Assert.Equal(["done todo1", "done todo2", "done todo3"], _todo.ByTask.Where(l => l.StartsWith("done", StringComparison.Ordinal)));
    }

    [Fact]
    public void A_task_picked_along_for_one_run_cant_start_another()
    {
        _engine.Start(new RunStart(BuiltInTeams.FullId, "Export pages", "D:/repo", "", "", false, new RunTodo("todo1", "w1"), Also: ["todo2"]));

        Assert.Throws<TeamRuleException>(() => _engine.Start(new RunStart(BuiltInTeams.FullId, "Print pages", "D:/repo", "", "", false, new RunTodo("todo2", "w1"))));
        Assert.Throws<TeamRuleException>(() => _engine.Start(new RunStart(BuiltInTeams.FullId, "Print pages", "D:/repo", "", "", false, new RunTodo("todo9", "w1"), Also: ["todo1"])));
    }

    [Fact]
    public async Task A_landing_that_finishes_after_Close_for_now_opens_no_terminal_until_Resume()
    {
        var run = Start();
        var orch = Opened(run, "p-orch");
        _engine.ProposePlan(orch, [new("Only task", "", [], false)], "");
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, "abc1234", "done", "");
        _engine.MemberOpened(run.Id, "reviewer", "p-rev");
        _engine.Review("p-rev", "abc1234", true, "");
        _git.Hold = new TaskCompletionSource<LandOutcome>();
        var landing = _engine.LandAsync(run.Id, 1);

        _engine.CloseForNow(run.Id);
        _terms.Opened.Clear();
        _git.Hold.SetResult(new LandOutcome(true, ""));
        await landing;

        Assert.Equal(RunStates.Closed, run.State);
        Assert.Empty(_terms.Opened);
        _engine.Resume(run.Id);
        // What waited goes with the prompt it resumes on: said once, not left for a turn's end that may not come.
        var resumed = Assert.Single(_terms.Opened, o => o.Member == "orchestrator");
        Assert.Contains("Every task is accepted", resumed.Prompt);
        Assert.Empty(run.Pending);
    }

    [Fact]
    public async Task A_landing_that_cannot_be_undone_after_Close_for_now_stays_closed_and_resumes_paused()
    {
        var run = Approved();
        _git.Hold = new TaskCompletionSource<LandOutcome>();
        var landing = _engine.LandAsync(run.Id, 1);

        _engine.CloseForNow(run.Id);
        _terms.Opened.Clear();
        _git.Hold.SetResult(new LandOutcome(false, "reset failed", Stuck: true));
        await landing;

        Assert.Equal(RunStates.Closed, run.State);
        Assert.Empty(_terms.Opened);
        Assert.Equal(InboxKinds.Stuck, _view.Asked[^1].Kind);
        _engine.Resume(run.Id);
        Assert.Equal(RunStates.Paused, run.State);
    }
}
