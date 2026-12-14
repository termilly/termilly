using System.IO;
using System.Text;
using Termilly.Desktop.Conversations;
using Termilly.Desktop.Services;
using Termilly.Shared;

namespace Termilly.Desktop.Tests;

/// <summary>Each agent's past conversations read from where it keeps them, as Claude Code 2.1, Codex 0.177, Copilot 1.0 and OpenCode 2.4 write them.</summary>
public sealed class ConversationSourcesTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-conversations-" + Guid.NewGuid().ToString("N"));

    public ConversationSourcesTests() => Directory.CreateDirectory(_dir);

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private string Write(string relative, params string[] lines)
    {
        var path = Path.Combine(_dir, relative);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllLines(path, lines);
        return path;
    }

    private static Conversation ReadOnly(IConversationSource source)
    {
        var file = Assert.Single(source.List([])!.Files);
        return Assert.IsType<Conversation>(source.Read(file));
    }

    [Fact]
    public void Claude_gives_prompts_and_replies_its_title_folder_branch_and_model_and_leaves_out_what_it_adds()
    {
        const string s = "11111111-2222-3333-4444-555555555555";
        Write($"projects/D--work/{s}.jsonl",
            """{"type":"user","message":{"role":"user","content":"why does the build fail?"},"timestamp":"2026-12-01T10:00:00Z","cwd":"D:\\work","gitBranch":"main","entrypoint":"cli","sessionId":"x"}""",
            """{"type":"user","message":{"role":"user","content":"<command-name>/clear</command-name>"},"timestamp":"2026-12-01T10:00:01Z","cwd":"D:\\work"}""",
            """{"type":"user","isMeta":true,"message":{"role":"user","content":"Caveat: added"},"timestamp":"2026-12-01T10:00:01Z"}""",
            """{"type":"assistant","message":{"model":"claude-opus-5-5","content":[{"type":"thinking","thinking":"hm"},{"type":"text","text":"A missing using."},{"type":"tool_use","name":"Read"}]},"timestamp":"2026-12-01T10:00:05Z","cwd":"D:\\work","gitBranch":"fix/build"}""",
            """{"type":"user","message":{"role":"user","content":[{"type":"tool_result","content":"file text"}]},"timestamp":"2026-12-01T10:00:06Z"}""",
            """{"type":"assistant","isSidechain":true,"message":{"content":[{"type":"text","text":"a subagent's"}]},"timestamp":"2026-12-01T10:00:07Z"}""",
            """{"type":"ai-title","aiTitle":"Fix the build","sessionId":"x"}""");
        Write($"projects/D--work/{s}/subagents/agent-1.jsonl", """{"type":"user","message":{"content":"sub"},"timestamp":"2026-12-01T10:00:00Z"}""");

        var c = ReadOnly(new ClaudeConversations(Path.Combine(_dir, "projects")));

        Assert.Equal((AgentKinds.Claude, s, "Fix the build", @"D:\work", "fix/build", "claude-opus-5-5", false, 1),
            (c.Info.Agent, c.Info.Session, c.Info.Title, c.Info.Folder, c.Info.Branch, c.Info.Model, c.Info.Background, c.Info.Prompts));
        Assert.Equal([(Speaker.You, "why does the build fail?"), (Speaker.Agent, "A missing using.")], c.Turns.Select(t => (t.Who, t.Text)));
        Assert.Equal(DateTimeOffset.Parse("2026-12-01T10:00:00Z", System.Globalization.CultureInfo.InvariantCulture).ToUnixTimeMilliseconds(), c.Info.StartedAt);
    }

    [Fact]
    public void Claude_print_mode_is_background_a_custom_title_wins_and_no_prompt_means_nothing_to_show()
    {
        Write("projects/p/aaaaaaaa-1.jsonl",
            """{"type":"user","message":{"content":"review this"},"entrypoint":"sdk-cli","timestamp":"2026-12-01T10:00:00Z"}""",
            """{"type":"ai-title","aiTitle":"Review"}""",
            """{"type":"custom-title","customTitle":"Mine"}""");
        Write("projects/q/bbbbbbbb-2.jsonl", """{"type":"ai-title","aiTitle":"Empty"}""");
        var source = new ClaudeConversations(Path.Combine(_dir, "projects"));
        var files = source.List([])!.Files.OrderBy(f => f.Session).ToArray();

        var c = source.Read(files[0])!;
        Assert.Equal(("Mine", true), (c.Info.Title, c.Info.Background));
        Assert.Null(source.Read(files[1]));
    }

    [Fact]
    public void Codex_reads_its_rollout_with_the_thread_name_and_marks_exec_runs_as_background()
    {
        const string s = "01a26de7-5d87-70e3-8011-57d23b580ae9";
        Write($"codex/sessions/2026/12/13/rollout-2026-12-13T05-36-49-{s}.jsonl",
            """{"timestamp":"2026-12-13T05:36:49Z","type":"session_meta","payload":{"id":"x","cwd":"D:\\work","source":"cli","git":{"branch":"main"}}}""",
            """{"timestamp":"2026-12-13T05:36:49Z","type":"turn_context","payload":{"model":"gpt-6.2"}}""",
            """{"timestamp":"2026-12-13T05:36:50Z","type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"<environment_context>x</environment_context>"}]}}""",
            """{"timestamp":"2026-12-13T05:36:50Z","type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"# AGENTS.md instructions for D:\\work"}]}}""",
            """{"timestamp":"2026-12-13T05:36:51Z","type":"response_item","payload":{"type":"message","role":"developer","content":[{"type":"input_text","text":"rules"}]}}""",
            """{"timestamp":"2026-12-13T05:36:52Z","type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"where are the skills?"}]}}""",
            """{"timestamp":"2026-12-13T05:36:53Z","type":"response_item","payload":{"type":"message","role":"assistant","content":[{"type":"output_text","text":"In ~/.orca."}]}}""");
        Write("codex/session_index.jsonl", $$"""{"id":"{{s}}","thread_name":"Find skills"}""");

        var c = ReadOnly(new CodexConversations(Path.Combine(_dir, "codex")));

        Assert.Equal((s, "Find skills", @"D:\work", "main", "gpt-6.2", false), (c.Info.Session, c.Info.Title, c.Info.Folder, c.Info.Branch, c.Info.Model, c.Info.Background));
        Assert.Equal([(Speaker.You, "where are the skills?"), (Speaker.Agent, "In ~/.orca.")], c.Turns.Select(t => (t.Who, t.Text)));

        Write($"codex/sessions/2026/12/13/rollout-2026-12-13T05-36-49-{s}.jsonl",
            """{"timestamp":"2026-12-13T05:36:49Z","type":"session_meta","payload":{"cwd":"D:\\work","source":"exec"}}""",
            """{"timestamp":"2026-12-13T05:36:52Z","type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"review"}]}}""");
        Assert.True(ReadOnly(new CodexConversations(Path.Combine(_dir, "codex"))).Info.Background);
    }

    [Fact]
    public void Copilot_reads_its_events_and_the_name_in_its_workspace_file()
    {
        const string s = "3076d675-db95-4faf-a872-bd3236646c7c";
        Write($"copilot/{s}/events.jsonl",
            """{"type":"session.start","data":{"sessionId":"x","context":{"cwd":"D:\\work"}},"timestamp":"2026-12-14T09:58:34Z"}""",
            """{"type":"session.model_change","data":{"newModel":"auto"},"timestamp":"2026-12-14T09:58:35Z"}""",
            """{"type":"user.message","data":{"content":"Only reply with: ok","transformedContent":"<current_datetime>"},"timestamp":"2026-12-14T09:59:06Z"}""",
            """{"type":"assistant.message","data":{"model":"mai-code-2-flash","content":"ok"},"timestamp":"2026-12-14T09:59:07Z"}""");
        Write($"copilot/{s}/workspace.yaml", "id: " + s, "name: Session Acknowledgment", "user_named: false");

        var c = ReadOnly(new CopilotConversations(Path.Combine(_dir, "copilot")));

        Assert.Equal((s, "Session Acknowledgment", @"D:\work", "mai-code-2-flash"), (c.Info.Session, c.Info.Title, c.Info.Folder, c.Info.Model));
        Assert.Equal([(Speaker.You, "Only reply with: ok"), (Speaker.Agent, "ok")], c.Turns.Select(t => (t.Who, t.Text)));
    }

    private sealed class FakeOpenCode : IProcessRunner
    {
        public List<ProcessRequest> Asked { get; } = [];

        public ProcessResult Run(ProcessRequest request)
        {
            Asked.Add(request);
            var text = request.Arguments[1] == "list"
                ? """[{"id":"ses_a1b2c3d4","title":"Codebase first impressions","updated":1796859835185,"created":1796859631345,"directory":"D:\\work"}]"""
                : """{"info":{"id":"ses_a1b2c3d4"},"messages":[{"type":"user","text":"how does it look?","time":{"created":1796859631430}},{"type":"assistant","model":{"id":"big-pickle"},"content":[{"type":"reasoning","text":"hm"},{"type":"text","text":"Tidy."}],"time":{"created":1796859638584}}]}""";
            return new ProcessResult(0, Encoding.UTF8.GetBytes(text), "", false);
        }

        public Task<ProcessResult> RunAsync(ProcessRequest request, CancellationToken cancel = default) => Task.FromResult(Run(request));
    }

    [Fact]
    public void OpenCode_lists_a_project_once_per_repository_and_reads_a_session_from_its_export()
    {
        var repo = Directory.CreateDirectory(Path.Combine(_dir, "repo")).FullName;
        var worktree = Directory.CreateDirectory(Path.Combine(_dir, "repo.worktrees", "a")).FullName;
        var database = Write("opencode.db", "x");
        var runner = new FakeOpenCode();
        var source = new OpenCodeConversations(database, runner, () => "opencode", TimeProvider.System, Path.Combine(_dir, "no-temp"));

        var file = Assert.Single(source.List([worktree, repo])!.Files);
        var c = source.Read(file)!;

        Assert.Equal(repo, Assert.Single(runner.Asked, r => r.Arguments[1] == "list").WorkingDirectory);
        Assert.Equal(("ses_a1b2c3d4", "Codebase first impressions", @"D:\work", "big-pickle"), (c.Info.Session, c.Info.Title, c.Info.Folder, c.Info.Model));
        Assert.Equal([(Speaker.You, "how does it look?"), (Speaker.Agent, "Tidy.")], c.Turns.Select(t => (t.Who, t.Text)));
        Assert.Single(source.List([repo])!.Files); // not asked again: the database didn't change
        Assert.Single(runner.Asked, r => r.Arguments[1] == "list");
    }

    [Fact]
    public void OpenCode_is_left_out_when_it_isnt_installed()
    {
        var runner = new FakeOpenCode();
        var source = new OpenCodeConversations(Write("opencode.db", "x"), runner, () => null, TimeProvider.System);
        Assert.Null(source.List([_dir]));
        Assert.Empty(runner.Asked);
    }

    [Fact]
    public void Files_not_named_by_a_session_id_are_left_out_so_they_never_reach_a_command_line()
    {
        Write("projects/p/abcdefgh;calc.jsonl", """{"type":"user","message":{"content":"hi"}}""");
        Write("projects/p/abcdefgh-ok.jsonl", """{"type":"user","message":{"content":"hi"}}""");
        Assert.Equal(["abcdefgh-ok"], new ClaudeConversations(Path.Combine(_dir, "projects")).List([])!.Files.Select(f => f.Session));
    }

    [Fact]
    public void A_prompt_that_starts_with_markup_is_the_users_while_the_agents_own_tags_are_left_out()
    {
        Write("projects/p/abcdefgh-1.jsonl",
            """{"type": "user", "message": {"content": "<div> is centred wrong"}}""",
            """{"type":"user","message":{"content":"<system-reminder>added</system-reminder>"}}""",
            """{"type":"user","message":{"content":"<local-command-stdout>x</local-command-stdout>"}}""");
        var c = ReadOnly(new ClaudeConversations(Path.Combine(_dir, "projects")));
        Assert.Equal(["<div> is centred wrong"], c.Turns.Select(t => t.Text)); // written with spaces, and still read
    }

    [Fact]
    public void A_renamed_Codex_thread_is_named_anew_without_reading_its_rollout_again()
    {
        const string s = "01a26de7-5d87-70e3-8011-57d23b580ae9";
        Write($"codex/sessions/2026/12/13/rollout-2026-12-13T05-36-49-{s}.jsonl",
            """{"timestamp":"2026-12-13T05:36:52Z","type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"hi"}]}}""");
        Write("codex/session_index.jsonl", $$"""{"id":"{{s}}","thread_name":"Old"}""");
        var source = new CodexConversations(Path.Combine(_dir, "codex"));
        var file = Assert.Single(source.List([])!.Files);

        Write("codex/session_index.jsonl", $$"""{"id":"{{s}}","thread_name":"Old"}""", $$"""{"id":"{{s}}","thread_name":"New"}""");
        source.List([]);

        Assert.Equal("New", ((IConversationSource)source).Title(file));
    }

    [Fact]
    public void OpenCode_cant_tell_before_it_listed_and_a_failed_export_is_tried_again()
    {
        var database = Write("opencode.db", "x");
        var none = new OpenCodeConversations(database, new FakeOpenCode(), () => "opencode", TimeProvider.System, Path.Combine(_dir, "no-temp"));
        var nothing = none.List([])!; // no folder to ask yet: none listed, and none gone
        Assert.Equal((0, false, 0), (nothing.Files.Count, nothing.Complete, nothing.Removed?.Count ?? 0));

        var repo = Directory.CreateDirectory(Path.Combine(_dir, "repo")).FullName;
        var failing = new FailingExport();
        var source = new OpenCodeConversations(database, failing, () => "opencode", TimeProvider.System, Path.Combine(_dir, "no-temp"));
        var file = Assert.Single(source.List([repo])!.Files);
        Assert.Throws<IOException>(() => source.Read(file));
    }


    [Fact]
    public void A_line_shaped_otherwise_is_skipped_and_the_rest_of_the_conversation_kept()
    {
        Write("projects/p/abcdefgh-2.jsonl",
            """{"type":"user","message":{"content":"first"}}""",
            """{"type":"user","message":"unexpected"}""",
            """{"type":"assistant","isSidechain":"yes","message":{"content":[{"type":"text","text":"reply"}]}}""");
        var c = ReadOnly(new ClaudeConversations(Path.Combine(_dir, "projects")));
        Assert.Equal(["first", "reply"], c.Turns.Select(t => t.Text));
    }

    private sealed class FailingExport : IProcessRunner
    {
        private readonly FakeOpenCode _list = new();

        public ProcessResult Run(ProcessRequest request) =>
            request.Arguments[1] == "list" ? _list.Run(request) : new ProcessResult(1, [], "busy", false);

        public Task<ProcessResult> RunAsync(ProcessRequest request, CancellationToken cancel = default) => Task.FromResult(Run(request));
    }
}
