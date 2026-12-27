extern alias agent;

using System.IO;
using System.Text;
using System.Text.Json.Nodes;
using agent::Termilly.Agent;
using Termilly.Shared;

namespace Termilly.Desktop.Tests;

public sealed class AgentHooksTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-tests", Guid.NewGuid().ToString("N"));

    public AgentHooksTests() => Directory.CreateDirectory(_dir);

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private static AgentEvent Event(string name, string? tool = null) => new("pane-1", name, null, tool, null, null);

    // ---- What events mean ----

    [Theory]
    [InlineData("SessionStart", "idle")]
    [InlineData("UserPromptSubmit", "working")]
    [InlineData("PreToolUse", "working")]
    [InlineData("PostToolUse", "working")]
    [InlineData("PreCompact", "working")]
    [InlineData("PermissionRequest", "needs-input")]
    [InlineData("Stop", "done")]
    [InlineData("StopFailure", "error")]
    [InlineData("SessionEnd", "exited")]
    [InlineData("Interrupt", "idle")]
    [InlineData("Notification", null)]
    [InlineData("SelfTest", null)]
    public void Events_map_to_pane_states(string hookEvent, string? state) =>
        Assert.Equal(state, AgentHooks.StateFor(Event(hookEvent)));

    [Theory]
    [InlineData("Interrupt", AgentStates.Done)]
    [InlineData("SessionStart", AgentStates.Idle)]
    public void To_a_team_an_interrupted_turn_is_over_and_a_started_agent_only_idle(string hook, string state)
    {
        Assert.Equal(AgentStates.Idle, AgentHooks.StateFor(Event(hook)));
        Assert.Equal(state, AgentHooks.ToListener(Event(hook), AgentStates.Idle));
    }

    [Fact]
    public void Claude_asking_a_question_needs_the_user() =>
        Assert.Equal("needs-input", AgentHooks.StateFor(Event("PreToolUse", "AskUserQuestion")));

    [Fact]
    public void Each_agent_asks_with_its_own_question_tool()
    {
        Assert.Equal("needs-input", AgentHooks.StateFor(Event("PreToolUse", "ask_user") with { Agent = "copilot" }));
        Assert.Equal("working", AgentHooks.StateFor(Event("PreToolUse", "AskUserQuestion") with { Agent = "copilot" }));
        Assert.Equal("working", AgentHooks.StateFor(Event("PreToolUse", "ask_user")));
    }

    /// <summary>Copilot's events come as Claude Code's do: the same states, and its session.</summary>
    [Fact]
    public void A_copilot_event_says_it_is_copilots()
    {
        const string Prompt = """{"hook_event_name":"UserPromptSubmit","session_id":"13d6ee90-bd62-47c3-b24a-70133836d9e3","cwd":"C:\\w","prompt":"Run echo hi"}""";
        var copilot = AgentHooks.Parse(Protocol.Message("p", "UserPromptSubmit", Prompt, "copilot"))!;
        Assert.Equal("copilot", copilot.Agent);
        Assert.Equal("13d6ee90-bd62-47c3-b24a-70133836d9e3", copilot.Session);
        Assert.Equal("Run echo hi", copilot.Prompt);
        Assert.Equal("working", AgentHooks.StateFor(copilot));
    }

    [Fact]
    public void Copilots_plugin_runs_the_helper_for_each_event()
    {
        var hooks = CopilotPlugin.Hooks(@"C:\T\agent\termilly-hook.exe")["hooks"]!.AsObject();
        Assert.Equal(HookEvents.Copilot.Select(e => e.Event), hooks.Select(h => h.Key));
        var stop = hooks["Stop"]![0]!;
        Assert.Equal("& \"C:/T/agent/termilly-hook.exe\" hook 1 Stop copilot", (string?)stop["powershell"]);
        Assert.Equal("\"C:/T/agent/termilly-hook.exe\" hook 1 Stop copilot", (string?)stop["bash"]);
        Assert.Null(stop["matcher"]);
        Assert.Equal(".*", (string?)hooks["PreToolUse"]![0]!["matcher"]);
        Assert.Equal("*", (string?)CopilotPlugin.Mcp()["mcpServers"]!["termilly"]!["tools"]![0]);
        // A question for the user (notify_user) waits for them as long as Termilly lets it.
        Assert.Equal((long)PipeTimeouts.QuestionTool.TotalMilliseconds, (long?)CopilotPlugin.Mcp()["mcpServers"]!["termilly"]!["timeout"]);
    }

    // ---- Codex ----

    /// <summary>A Codex hook payload, as Codex 0.167 sent it.</summary>
    private const string CodexPrompt = """
        { "session_id": "01a1c01a-29e1-7d33-99f6-3b14dcf53b06", "turn_id": "t1", "transcript_path": "C:\\x.jsonl",
          "cwd": "C:\\work", "hook_event_name": "UserPromptSubmit", "model": "m", "permission_mode": "default",
          "prompt": "Run echo hi" }
        """;

    [Fact]
    public void A_codex_event_says_it_is_codexs_and_a_claude_one_says_nothing()
    {
        var codex = AgentHooks.Parse(Protocol.Message("p", "UserPromptSubmit", CodexPrompt, "codex"))!;
        Assert.Equal("codex", codex.Agent);
        Assert.Equal("01a1c01a-29e1-7d33-99f6-3b14dcf53b06", codex.Session);
        Assert.Equal("Run echo hi", codex.Prompt);
        Assert.Equal("working", AgentHooks.StateFor(codex));

        var claude = Protocol.Message("p", "UserPromptSubmit", CodexPrompt);
        Assert.DoesNotContain("\"agent\"", claude);
        Assert.Equal("claude", AgentHooks.Parse(claude)!.Agent);
    }

    [Fact]
    public void An_agent_this_version_doesnt_know_is_never_taken_for_claude_code()
    {
        Assert.Null(AgentHooks.Parse("""{ "v": 1, "pane": "p", "event": "Stop", "agent": "something" }"""));
        Assert.Equal("claude", AgentHooks.Parse("""{ "v": 1, "pane": "p", "event": "Stop" }""")!.Agent); // an older helper's
    }

    /// <summary>What a start can use, with the parts a test is about.</summary>
    private static AgentLaunch Launch(string settings = "", string hook = "", string cli = "", bool windows = true) => new(settings, hook, cli, windows);

    private static IReadOnlyList<string> Codex(string cli, bool windows) => new CodexStarter(new FakeCodexInstall(null)).Arguments(Launch(cli: cli, windows: windows));

    [Fact]
    public void Only_codex_gets_the_hook_program_in_a_variable()
    {
        Assert.Equal(new Dictionary<string, string> { ["TERMILLY_HOOK_EXE"] = "h.exe" }, new CodexStarter(new FakeCodexInstall(null)).Variables(Launch(hook: "h.exe")));
        Assert.Empty(((IAgentStarter)new ClaudeStarter()).Variables(Launch(hook: "h.exe")));
    }

    [Fact]
    public void A_codex_subagents_own_events_are_told_apart() =>
        Assert.Equal([null, "UserPromptSubmit", "UserPromptSubmit"],
            new[] { """{ "session_id": "sub", "agent_id": "a1", "agent_type": "worker" }""", CodexPrompt, null }
                .Select(p => new CodexEvents().Read("UserPromptSubmit", p)?.Event));

    [Fact]
    public void Claude_gets_the_mcp_server_only_once_termilly_wrote_it_beside_the_hooks()
    {
        Directory.CreateDirectory(_dir);
        var settings = Path.Combine(_dir, "claude-settings.json");
        Assert.Equal(["--settings", settings], new ClaudeStarter().Arguments(Launch(settings)));

        var mcp = Path.Combine(_dir, "claude-mcp.json");
        ClaudeMcpConfig.Write(mcp);
        // --mcp-config takes several files: --settings after it ends its list, so a prompt or subcommand after them stays one.
        Assert.Equal(["--mcp-config", mcp, "--settings", settings], new ClaudeStarter().Arguments(Launch(settings)));
        // One stdio server named termilly, with no environment of its own: it gets Claude Code's, which names its terminal.
        var server = JsonNode.Parse(File.ReadAllText(mcp))!["mcpServers"]!["termilly"]!;
        Assert.Equal("stdio", server["type"]!.GetValue<string>());
        Assert.Equal(["mcp"], server["args"]!.AsArray().Select(a => a!.GetValue<string>()));
        Assert.Null(server["env"]);
    }

    [Fact]
    public void Codex_gets_a_hook_for_each_event_and_the_mcp_server()
    {
        var args = Codex(@"C:\a\termilly.exe", windows: true);
        var values = args.Where((_, i) => i % 2 == 1).ToList();
        Assert.All(args.Where((_, i) => i % 2 == 0), a => Assert.Equal("-c", a));
        Assert.Equal(Termilly.Shared.HookEvents.Codex.Count + 2, values.Count);
        // Inline, as Claude Code: on the alternate screen Codex takes the mouse from Termilly's menu, links and selection.
        Assert.Contains("tui.alternate_screen='never'", values);
        // PowerShell runs a hook's command on Windows: the helper is in a variable, which needs & to be run.
        Assert.Contains("""hooks.SessionStart=[{hooks=[{type='command',command='& $env:TERMILLY_HOOK_EXE hook 1 SessionStart codex',timeout=3}]}]""", values);
        Assert.Contains("""hooks.PreToolUse=[{matcher='*',hooks=[{type='command',command='& $env:TERMILLY_HOOK_EXE hook 1 PreToolUse codex',timeout=3}]}]""", values);
        Assert.Contains("""mcp_servers.termilly={command='C:\a\termilly.exe',args=['mcp'],env_vars=['TERMILLY_PANE_ID','TERMILLY_PIPE','TERMILLY_TEAM','TERMILLY_WORKER','TERMILLY_HANDED'],tool_timeout_sec=28810,default_tools_approval_mode='approve'}""", values);
        // npm's codex.cmd goes through cmd, which a double quote would let run what follows an &.
        Assert.All(values, v => Assert.DoesNotContain("\"", v));
        // The same every run: Codex remembers a trusted hook by its exact definition.
        Assert.Equal(args, Codex(@"C:\a\termilly.exe", windows: true));
    }

    [Fact]
    public void Codex_hooks_are_the_same_wherever_termilly_runs_from()
    {
        // The helper's path isn't in them: an update's new folder, or a build of one's own, isn't a hook to review again.
        static List<string> Hooks(string cli, bool windows) => Codex(cli, windows).Where(a => a.StartsWith("hooks.", StringComparison.Ordinal)).ToList();
        Assert.Equal(Hooks(@"C:\Program Files\Termilly\agent\termilly.exe", windows: true), Hooks(@"D:\dev\bin\Debug\agent\termilly.exe", windows: true));
        Assert.Equal(Hooks("/opt/termilly/agent/termilly", windows: false), Hooks("/home/u/build/agent/termilly", windows: false));
        Assert.All(Hooks(@"C:\x\termilly.exe", windows: true), h => Assert.DoesNotContain("termilly-hook", h));
    }

    [Fact]
    public void Codex_hooks_elsewhere_run_the_helper_through_sh() =>
        Assert.Contains("""hooks.Stop=[{hooks=[{type='command',command='"$TERMILLY_HOOK_EXE" hook 1 Stop codex',timeout=3}]}]""",
            Codex("/opt/termilly", windows: false));

    private static IReadOnlyList<string> CodexStarting(FakeCodexInstall install, params string[] own) =>
        new CodexStarter(install).Arguments(Launch(cli: @"C:\a\termilly.exe") with { Agent = @"C:\npm\codex.cmd", UserArguments = own });

    [Fact]
    public void Codex_from_0_175_gets_termillys_settings_as_its_own_profile_file_since_it_drops_most_of_c()
    {
        var install = new FakeCodexInstall(new Version(0, 175, 0));
        Assert.Equal(["-p", "termilly"], CodexStarting(install));
        Assert.Equal([@"C:\npm\codex.cmd"], install.Asked);
        var (path, text) = Assert.Single(install.Written);
        Assert.Equal(Path.Combine("home", ".codex", "termilly.config.toml"), path);
        // The same settings the -c values gave, a line each: hooks, the MCP server, the inline screen.
        var legacy = CodexStarting(new FakeCodexInstall(new Version(0, 174, 2))).Where((_, i) => i % 2 == 1);
        Assert.All(legacy, value => Assert.Contains(value, text.Split('\n').Select(l => l.TrimEnd('\r'))));
        Assert.Contains("""hooks.SessionStart=[{hooks=[{type='command',command='& $env:TERMILLY_HOOK_EXE hook 1 SessionStart codex',timeout=3}]}]""", text, StringComparison.Ordinal);
    }

    [Fact]
    public void Older_codex_a_profile_of_the_users_own_or_a_file_that_cant_be_written_keep_the_c_values()
    {
        static bool AllC(IReadOnlyList<string> args) => args.Count > 2 && args.Where((_, i) => i % 2 == 0).All(a => a == "-c");
        Assert.True(AllC(CodexStarting(new FakeCodexInstall(new Version(0, 174, 0)))));
        Assert.True(AllC(CodexStarting(new FakeCodexInstall(null))));
        Assert.True(AllC(CodexStarting(new FakeCodexInstall(new Version(0, 175, 0), writes: false))));
        foreach (var own in new[] { new[] { "-p", "work" }, ["--profile", "work"], ["--profile=work"], ["-pwork"] })
        {
            var install = new FakeCodexInstall(new Version(0, 176, 0));
            Assert.True(AllC(CodexStarting(install, own)));
            Assert.Empty(install.Written);
        }
    }

    [Fact]
    public void Codex_gets_the_profile_for_its_sessions_and_a_prompt_but_c_for_commands_that_refuse_p()
    {
        static bool Profile(params string[] own) => CodexStarting(new FakeCodexInstall(new Version(0, 175, 0)), own).SequenceEqual(["-p", "termilly"]);
        Assert.True(Profile("exec", "fix it"));
        Assert.True(Profile("resume", "--last"));
        Assert.True(Profile("fix the failing test"));
        Assert.True(Profile("exec", "--", "-print this"));
        Assert.False(Profile("login"));
        Assert.False(Profile("features", "list"));
    }

    [Fact]
    public void Codexs_folder_gets_termillys_file_once_and_a_file_of_the_users_own_is_left_alone()
    {
        Directory.CreateDirectory(_dir);
        var path = Path.Combine(_dir, "termilly.config.toml");
        var install = new CodexInstall();
        Assert.True(install.Write(path, "# ours\nline=1\n"));
        Assert.True(install.Write(path, "# ours\nline=2\n"));
        Assert.Equal("# ours\nline=2\n", File.ReadAllText(path));
        File.WriteAllText(path, "model='mine'\n");
        Assert.False(install.Write(path, "# ours\nline=3\n"));
        Assert.Equal("model='mine'\n", File.ReadAllText(path));
    }

    [Fact]
    public void Termillys_file_in_Codexs_folder_keeps_the_hooks_Codex_was_told_to_trust()
    {
        Directory.CreateDirectory(_dir);
        var path = Path.Combine(_dir, "termilly.config.toml");
        var install = new CodexInstall();
        Assert.True(install.Write(path, "# ours\nline=1\n"));
        // What Codex adds once the user picks "Trust all and continue": tables after Termilly's lines.
        const string trusted = "\n[hooks.state]\n\n[hooks.state.'termilly.config.toml:stop:0:0']\ntrusted_hash = \"sha256:44ce\"\n";
        File.AppendAllText(path, trusted);

        Assert.True(install.Write(path, "# ours\nline=1\n"));
        Assert.Equal("# ours\nline=1\n" + trusted, File.ReadAllText(path));
        Assert.True(install.Write(path, "# ours\nline=2\n"));
        Assert.Equal("# ours\nline=2\n" + trusted, File.ReadAllText(path));
    }

    [Fact]
    public void Termillys_file_in_Codexs_folder_keeps_the_model_and_effort_Codex_saved()
    {
        Directory.CreateDirectory(_dir);
        var path = Path.Combine(_dir, "termilly.config.toml");
        var install = new CodexInstall();
        Assert.True(install.Write(path, "# ours\nline=1\ngone=1\n"));
        // What Codex's /model adds when its pick is saved as the default: values after Termilly's lines, before its tables.
        const string saved = "tui.screen_reader_detection_done = true\nmodel = \"gpt-6.2-astra\"\nmodel_reasoning_effort = \"high\"\n";
        const string trusted = "\n[hooks.state]\ntrusted_hash = \"sha256:44ce\"\n";
        File.AppendAllText(path, saved + trusted);

        // A line Termilly no longer writes goes; Codex's stay, through a start that changes nothing too.
        Assert.True(install.Write(path, "# ours\nline=2\n"));
        Assert.Equal("# ours\nline=2\n" + saved + trusted, File.ReadAllText(path));
        Assert.True(install.Write(path, "# ours\nline=2\n"));
        Assert.Equal("# ours\nline=2\n" + saved + trusted, File.ReadAllText(path));
    }

    [Fact]
    public void Termillys_file_in_Codexs_folder_has_each_value_once()
    {
        // A value of Termilly's that Codex wrote again in its own form would be there twice, and Codex reads no such file.
        Assert.Equal("# ours\nline=2\nmodel = \"m\"\n", CodexInstall.WithCodexsOwn("# ours\nline=1\nline = 1\nmodel = \"m\"\n", "# ours\nline=2\n"));
        Assert.Equal("# ours\nline=2\n", CodexInstall.WithCodexsOwn("# ours\nline=1\n", "# ours\nline=2\n"));
    }

    // ---- The hooks Termilly adds to Claude Code ----

    [Fact]
    public void Claude_settings_run_the_helper_for_every_event_with_forward_slashes()
    {
        var path = Path.Combine(_dir, "claude-settings.json");
        ClaudeHookSettings.Write(path, @"C:\Program Files\Termilly\agent\termilly-hook.exe");

        var hooks = JsonNode.Parse(File.ReadAllText(path))!["hooks"]!.AsObject();
        Assert.Contains("PermissionRequest", hooks.Select(h => h.Key));
        Assert.Contains("StopFailure", hooks.Select(h => h.Key));
        foreach (var (name, entries) in hooks)
        {
            var hook = entries![0]!["hooks"]![0]!;
            Assert.Equal($"\"C:/Program Files/Termilly/agent/termilly-hook.exe\" hook {AgentHooks.Version} {name}", hook["command"]!.GetValue<string>());
            Assert.Equal("command", hook["type"]!.GetValue<string>());
        }
        Assert.Equal("*", hooks["PreToolUse"]![0]!["matcher"]!.GetValue<string>());
        Assert.Null(hooks["Stop"]![0]!["matcher"]);
    }

    [Fact]
    public void Claude_starts_in_its_classic_view_unless_the_user_picked_one()
    {
        var path = Path.Combine(_dir, "claude-settings.json");
        var user = Path.Combine(_dir, "settings.json");
        string? View() => JsonNode.Parse(File.ReadAllText(path))!["tui"]?.GetValue<string>();

        ClaudeHookSettings.Write(path, @"C:\app\agent\termilly-hook.exe", userSettings: user); // no settings of theirs
        Assert.Equal("default", View());
        File.WriteAllText(user, """{ "theme": "dark" }""");
        ClaudeHookSettings.Write(path, @"C:\app\agent\termilly-hook.exe", userSettings: user);
        Assert.Equal("default", View());
        File.WriteAllText(user, """{ "tui": "fullscreen" }""");
        ClaudeHookSettings.Write(path, @"C:\app\agent\termilly-hook.exe", statusLine: true, userSettings: user);
        Assert.Null(View()); // theirs: --settings would win over it
        File.WriteAllText(user, """{ "tui": "default" }""");
        ClaudeHookSettings.Write(path, @"C:\app\agent\termilly-hook.exe", userSettings: user);
        Assert.Null(View());
    }

    [Fact]
    public void Claude_takes_the_terminals_colours_unless_the_user_picked_a_theme_beyond_light_or_dark()
    {
        var path = Path.Combine(_dir, "claude-settings.json");
        var user = Path.Combine(_dir, "settings.json");
        string? Theme() => JsonNode.Parse(File.ReadAllText(path))!["theme"]?.GetValue<string>();

        ClaudeHookSettings.Write(path, @"C:\app\agent\termilly-hook.exe", userSettings: user);
        Assert.Null(Theme()); // not told the window's mode: as before
        ClaudeHookSettings.Write(path, @"C:\app\agent\termilly-hook.exe", userSettings: user, lightWindow: false);
        Assert.Equal("dark-ansi", Theme());
        File.WriteAllText(user, """{ "theme": "dark" }""");
        ClaudeHookSettings.Write(path, @"C:\app\agent\termilly-hook.exe", userSettings: user, lightWindow: true);
        Assert.Equal("light-ansi", Theme());
        File.WriteAllText(user, """{ "theme": "dark-daltonized" }""");
        ClaudeHookSettings.Write(path, @"C:\app\agent\termilly-hook.exe", userSettings: user, lightWindow: true);
        Assert.Null(Theme()); // theirs: --settings would win over it
    }

    [Fact]
    public void Helper_and_app_agree_on_the_protocol()
    {
        Assert.Equal(Protocol.Version, AgentHooks.Version);
        var vars = SessionLaunch.WithAgent(new Dictionary<string, string>(), "p", "pipe", "s.json", @"C:\app\agent");
        Assert.Equal("p", vars[Protocol.PaneVariable]);
        Assert.Equal("pipe", vars[Protocol.PipeVariable]);
        Assert.Equal("s.json", vars[Protocol.SettingsVariable]);
        Assert.Equal("", vars[Protocol.ShimVariable]); // empty removes an inherited one
    }

    // ---- The status line (plan limits) ----

    [Fact]
    public void The_status_line_is_added_only_when_asked_and_keeps_the_users_padding()
    {
        var path = Path.Combine(_dir, "claude-settings.json");
        ClaudeHookSettings.Write(path, @"C:\app\agent\termilly-hook.exe");
        Assert.Null(JsonNode.Parse(File.ReadAllText(path))!["statusLine"]);

        var user = Path.Combine(_dir, "settings.json");
        File.WriteAllText(user, """{ "statusLine": { "type": "command", "command": "~/.claude/line.sh", "padding": 2, "refreshInterval": 10 } }""");
        ClaudeHookSettings.Write(path, @"C:\app\agent\termilly-hook.exe", statusLine: true, userSettings: user);
        var line = JsonNode.Parse(File.ReadAllText(path))!["statusLine"]!;
        Assert.Equal($"\"C:/app/agent/termilly-hook.exe\" statusline {AgentHooks.Version}", line["command"]!.GetValue<string>());
        Assert.Equal((2, 10), (line["padding"]!.GetValue<int>(), line["refreshInterval"]!.GetValue<int>()));
    }

    [Fact]
    public void Only_the_plan_limits_leave_the_status_line()
    {
        const string input = """
            { "session_id": "s1", "transcript_path": "C:/secret/t.jsonl", "workspace": { "current_dir": "D:/work" },
              "cost": { "total_cost_usd": 1.5 },
              "context_window": { "used_percentage": 24.6, "context_window_size": 200000, "total_input_tokens": 49200, "current_usage": { "input_tokens": 2 } },
              "rate_limits": { "five_hour": { "used_percentage": 23.5, "resets_at": 1760180000 }, "seven_day": { "used_percentage": 140 } } }
            """;
        var line = StatusLine.Message("p1", input);
        Assert.DoesNotContain("secret", line);
        Assert.DoesNotContain("work", line);
        var e = AgentHooks.Parse(line)!;
        Assert.Equal(("p1", "StatusLine", "s1"), (e.Pane, e.Event, e.Session));
        Assert.Equal(new PlanWindow(23.5, 1760180000), e.Status!.Limits!.FiveHour);
        Assert.Equal(new PlanWindow(100, null), e.Status.Limits.SevenDay);
        Assert.Equal(new ContextFigures(24.6, 200_000, 49_200), e.Status.Context);
        Assert.Null(AgentHooks.StateFor(e));
    }

    [Fact]
    public void Without_a_subscription_or_an_older_claude_there_are_no_figures()
    {
        var e = AgentHooks.Parse(StatusLine.Message("p1", """{ "session_id": "s1" }"""))!;
        Assert.Equal(new PlanLimits(null, null), e.Status!.Limits);
        Assert.Null(e.Status.Context);
    }

    [Fact]
    public void The_users_status_line_is_found_project_first_and_never_termillys()
    {
        var home = Directory.CreateDirectory(Path.Combine(_dir, "home")).FullName;
        var project = Directory.CreateDirectory(Path.Combine(_dir, "project", ".claude")).Parent!.FullName;
        var input = $$"""{ "workspace": { "project_dir": {{System.Text.Json.JsonSerializer.Serialize(project)}} } }""";
        Assert.Null(StatusLine.UserCommand(input, home));

        File.WriteAllText(Path.Combine(home, "settings.json"), """{ "statusLine": { "type": "command", "command": "user-line" } }""");
        Assert.Equal("user-line", StatusLine.UserCommand(input, home));
        File.WriteAllText(Path.Combine(project, ".claude", "settings.json"), """{ "statusLine": { "type": "command", "command": "project-line" } }""");
        Assert.Equal("project-line", StatusLine.UserCommand(input, home));
        File.WriteAllText(Path.Combine(project, ".claude", "settings.local.json"), """{ "statusLine": { "command": "\"C:/app/agent/termilly-hook.exe\" statusline 1" } }""");
        Assert.Null(StatusLine.UserCommand(input, home));
    }

    [Fact]
    public void The_users_status_line_gets_and_gives_any_language()
    {
        // Version 0: Termilly isn't told, only the user's own line runs (here cat, which prints what it was given).
        var project = Directory.CreateDirectory(Path.Combine(_dir, "测试 Тест ąčęėį", ".claude")).Parent!.FullName;
        File.WriteAllText(Path.Combine(project, ".claude", "settings.json"), """{ "statusLine": { "command": "cat" } }""");
        var input = new JsonObject { ["workspace"] = new JsonObject { ["project_dir"] = project } }.ToJsonString(NonAscii);
        var output = new StringWriter();

        StatusLine.Run("0", new MemoryStream(Utf8Output.Encoding.GetBytes(input)), output);

        Assert.Equal(input, output.ToString());
    }

    [Fact]
    public void Printed_text_to_a_pipe_is_utf8_without_a_mark()
    {
        var pipe = new MemoryStream();
        using (var writer = Utf8Output.Writer(redirected: true, () => pipe, handle: 0))
        {
            writer.Write("Тест 测试 ąč");
        }
        Assert.Equal(System.Text.Encoding.UTF8.GetBytes("Тест 测试 ąč"), pipe.ToArray());
    }

    private static readonly System.Text.Json.JsonSerializerOptions NonAscii = new() { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    [Fact]
    public void The_plan_is_read_without_the_account_details()
    {
        var plan = ClaudePlan.Parse("""{ "loggedIn": true, "authMethod": "claude.ai", "email": "a@b.c", "orgName": "Org", "subscriptionType": "max" }""");
        Assert.Equal(new ClaudePlan.Info("max", "claude.ai", null, ClaudeAccount.Billings.Plan), plan);
    }

    [Fact]
    public void The_account_is_its_organization_and_how_it_pays_never_the_email()
    {
        const string org = "a95fb640-86c9-4af8-9432-a0e406a8cbfa";
        var plan = ClaudePlan.Parse($$"""{ "loggedIn": true, "authMethod": "claude.ai", "apiProvider": "firstParty", "email": "a@b.c", "orgId": "{{org}}", "subscriptionType": "max" }""");
        Assert.Equal(new ClaudePlan.Info("max", "claude.ai", org, ClaudeAccount.Billings.Plan), plan);

        var apiKey = ClaudePlan.Parse("""{ "loggedIn": true, "authMethod": "api_key", "apiProvider": "firstParty", "orgId": "not a guid" }""");
        Assert.Equal(new ClaudePlan.Info(null, "api_key", null, ClaudeAccount.Billings.Api), apiKey);
        var bedrock = ClaudePlan.Parse("""{ "loggedIn": true, "authMethod": "third_party", "apiProvider": "bedrock" }""");
        Assert.Equal(ClaudeAccount.Billings.Api, bedrock!.Billing);
        // A long-lived token names no plan: how it pays can't be told.
        Assert.Null(ClaudePlan.Parse("""{ "loggedIn": true, "authMethod": "oauth_token", "apiProvider": "firstParty" }""")!.Billing);
    }

    [Fact]
    public void A_servers_account_is_kept_only_where_it_is_what_it_should_be()
    {
        static string Base64(string text) => Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(text));
        var sent = Base64("""{"session":"s1","account":{"org":"A95FB640-86C9-4AF8-9432-A0E406A8CBFA","billing":"plan","plan":"max","machine":"me@box/Ubuntu"}}""");
        var e = AgentHooks.ParseRemote("tab-1", "Account", sent)!;
        Assert.Equal("Account", e.Event);
        Assert.Equal("s1", e.Session);
        Assert.Equal(new ClaudeAccount("a95fb640-86c9-4af8-9432-a0e406a8cbfa", "plan", "max", "me@box/Ubuntu"), e.Account);
        Assert.Null(AgentHooks.StateFor(e)); // it changes nothing about what the agent does

        // Anything printed in the terminal can send this: odd fields are dropped, the rest stays.
        var odd = Base64("""{"account":{"org":"../../x","billing":"free","plan":"<b>max</b>","machine":"me\u001b]0;x\u0007"}}""");
        Assert.Equal(new ClaudeAccount(null, null, null, null), AgentHooks.ParseRemote("t", "Account", odd)!.Account);
        Assert.Null(AgentHooks.ParseRemote("t", "Stop", Base64("{}"))!.Account);
    }

    // ---- What reaches the app ----

    [Fact]
    public void Subagents_pass_their_id_type_and_description_never_the_prompt()
    {
        // As captured from Claude Code 2.1.296 (research_notes/claude-subagent-hooks.md).
        var call = """
            {"session_id":"s","tool_name":"Agent","tool_use_id":"toolu_1",
             "tool_input":{"description":"List txt files","prompt":"my secret plan","subagent_type":"Explore","run_in_background":true},
             "tool_response":{"isAsync":true,"status":"async_launched","agentId":"a8e1","prompt":"my secret plan"}}
            """;
        var launched = AgentHooks.Parse(Protocol.Message("p", "PostToolUse", call))!;
        Assert.Equal(new Subagent(null, null, "toolu_1", "List txt files", "Explore", true, "a8e1"), launched.Subagent);
        Assert.DoesNotContain("secret", Protocol.Message("p", "PostToolUse", call));

        var inside = """{"session_id":"s","agent_id":"a8e1","agent_type":"Explore","tool_name":"Glob","tool_input":{"pattern":"*.txt"}}""";
        var tool = AgentHooks.Parse(Protocol.Message("p", "PreToolUse", inside))!;
        Assert.Equal(("a8e1", "Explore"), (tool.Subagent!.AgentId, tool.Subagent.AgentType));

        var stop = """{"session_id":"s","agent_id":"a8e1","agent_type":"Explore","last_assistant_message":"a.txt","agent_transcript_path":"C:/t.jsonl"}""";
        var stopped = AgentHooks.Parse(Protocol.Message("p", "SubagentStop", stop))!;
        Assert.Equal("a.txt", stopped.Message);
        Assert.Null(AgentHooks.StateFor(stopped)); // a subagent finishing doesn't make the terminal look done

        // The main conversation's own events have no subagent.
        Assert.Null(AgentHooks.Parse(Protocol.Message("p", "Stop", """{"session_id":"s","last_assistant_message":"DONE"}"""))!.Subagent);
    }

    [Theory]
    [InlineData("Bash", """{"command":"npm test -- --token=abc123"}""", "npm")]
    [InlineData("PowerShell", """{"command":"  Get-ChildItem; Remove-Item secret.txt"}""", "Get-ChildItem")]
    [InlineData("Grep", """{"pattern":"refreshToken","path":"src"}""", "refreshToken")]
    [InlineData("Read", """{"file_path":"C:/p/src/a.ts"}""", "C:/p/src/a.ts")]
    [InlineData("Agent", """{"subagent_type":"Explore","prompt":"find my secret"}""", "Explore")]
    [InlineData("WebFetch", """{"url":"https://example.com/?key=1"}""", null)]
    public void The_activity_line_gets_a_few_words_never_the_input(string tool, string input, string? target)
    {
        var payload = $$"""{"session_id":"abc","tool_name":"{{tool}}","tool_input":{{input}}}""";

        var e = AgentHooks.Parse(Protocol.Message("pane-1", "PreToolUse", payload))!;

        Assert.Equal(target, e.Target);
        Assert.DoesNotContain("abc123", Protocol.Message("pane-1", "PreToolUse", payload));
        Assert.DoesNotContain("secret", Protocol.Message("pane-1", "PreToolUse", payload));
    }

    [Fact]
    public void Only_the_prompt_the_user_sent_is_passed_on_cut_to_its_limit()
    {
        var sent = """{"session_id":"abc","hook_event_name":"UserPromptSubmit","prompt":"fix the build","transcript_path":"C:/t.jsonl"}""";
        Assert.Equal("fix the build", AgentHooks.Parse(Protocol.Message("p", "UserPromptSubmit", sent))!.Prompt);

        var longOne = $$"""{"session_id":"abc","prompt":"{{new string('a', Termilly.Shared.HookMessage.MaxPrompt + 50)}}"}""";
        Assert.Equal(Termilly.Shared.HookMessage.MaxPrompt + 1, AgentHooks.Parse(Protocol.Message("p", "UserPromptSubmit", longOne))!.Prompt!.Length);

        // Any other event's prompt field stays in the hook.
        Assert.Null(AgentHooks.Parse(Protocol.Message("p", "Stop", sent))!.Prompt);
    }

    [Fact]
    public void Messages_carry_only_what_termilly_shows()
    {
        var payload = """
            {"session_id":"abc","hook_event_name":"Stop","prompt":"my secret prompt","transcript_path":"C:/t.jsonl",
             "last_assistant_message":"All tests pass.","tool_input":{"command":"rm -rf /"}}
            """;
        var e = AgentHooks.Parse(Protocol.Message("pane-1", "Stop", payload))!;

        Assert.Equal(new AgentEvent("pane-1", "Stop", "abc", null, "All tests pass.", null), e);
        Assert.DoesNotContain("secret", Protocol.Message("pane-1", "Stop", payload));
        Assert.DoesNotContain("rm -rf", Protocol.Message("pane-1", "Stop", payload));

        // An edit tool passes the path of its file and the folder, and still nothing of the edit itself.
        var edit = """
            {"session_id":"abc","tool_name":"Edit","cwd":"C:/p","prompt":"my secret prompt",
             "tool_input":{"file_path":"C:/p/a.ts","old_string":"my secret","new_string":"new text"}}
            """;
        foreach (var hookEvent in new[] { "PreToolUse", "PostToolUse" })
        {
            var message = Protocol.Message("pane-1", hookEvent, edit);
            var parsed = AgentHooks.Parse(message)!;
            Assert.Equal(("C:/p/a.ts", "C:/p", "Edit"), (parsed.File, parsed.Cwd, parsed.Tool));
            Assert.DoesNotContain("secret", message);
            Assert.DoesNotContain("new text", message);
        }
        Assert.Null(AgentHooks.Parse(Protocol.Message("pane-1", "PermissionRequest", edit))!.File);
    }

    [Fact]
    public void Session_start_names_the_folder_the_session_resumes_in()
    {
        var payload = """{"session_id":"abc","cwd":"D:/Development/termilly","source":"startup"}""";
        Assert.Equal("D:/Development/termilly", AgentHooks.Parse(Protocol.Message("pane-1", "SessionStart", payload))!.Folder);
        Assert.Null(AgentHooks.Parse(Protocol.Message("pane-1", "Stop", payload))!.Folder);
    }

    [Theory]
    [InlineData("compact")]
    [InlineData("clear")]
    public void Session_start_after_compacting_or_clearing_keeps_the_folder_it_had(string source)
    {
        // Claude's folder drifts as it works (cd); the session still belongs to the one it started in, where
        // `claude --resume` finds it. A compaction or /clear reports the drifted one: it mustn't replace that.
        var payload = $$"""{"session_id":"abc","cwd":"D:/Development/termilly/src/js","source":"{{source}}"}""";
        Assert.Null(AgentHooks.Parse(Protocol.Message("pane-1", "SessionStart", payload))!.Folder);
    }

    [Theory]
    [InlineData("startup", false)]
    [InlineData("compact", false)]
    [InlineData("clear", true)]
    [InlineData("resume", false)]
    public void Session_start_says_whether_the_agent_switched_sessions_itself(string source, bool replaces)
    {
        var payload = $$"""{"session_id":"abc","cwd":"D:/work","source":"{{source}}"}""";
        var e = AgentHooks.Parse(Protocol.Message("pane-1", "SessionStart", payload))!;
        Assert.Equal(source, e.Source);
        Assert.Equal(replaces, Termilly.Shared.SessionSources.Replaces(e.Source));
    }

    [Theory]
    [InlineData("""{"session_id":"abc","cwd":"D:/work","source":"resume"}""")]
    [InlineData("""{"session_id":"abc","cwd":"D:/work"}""")]
    public void Session_start_on_a_resume_or_from_an_older_claude_names_the_folder(string payload) =>
        Assert.Equal("D:/work", AgentHooks.Parse(Protocol.Message("pane-1", "SessionStart", payload))!.Folder);

    [Theory]
    [InlineData("Bash")]
    [InlineData("PowerShell")]
    public void Shell_commands_pass_only_folders_and_the_program_never_the_command(string tool)
    {
        var payload = $$$"""{"tool_name":"{{{tool}}}","cwd":"C:/work","tool_input":{"command":"Copy-Item D:/temp/a.ps1 D:/temp/secret.ps1 -Verbose","file_path":"D:/temp/a.ps1"}}""";
        var message = Protocol.Message("p", "PreToolUse", payload);
        var e = AgentHooks.Parse(message)!;
        Assert.Equal((null, "C:/work", tool), (e.File, e.Cwd, e.Tool));
        Assert.Equal(["D:/temp"], e.Dirs!); // the folder the command names, nothing else from it
        Assert.DoesNotContain("a.ps1", message);
        Assert.DoesNotContain("secret", message);
        // Only the program it runs, for the activity line (js/agentline.js): never its arguments.
        Assert.Equal("Copy-Item", e.Target);
        Assert.DoesNotContain("Verbose", message);
    }

    [Theory]
    [InlineData("Bash")]
    [InlineData("PowerShell")]
    public void A_shell_command_the_agent_asks_to_run_passes_whole_only_while_it_asks(string tool)
    {
        // Its line breaks, indents and a backslash before a space all kept: the screen loses them.
        const string command = "cd /tmp &&\n  rm -rf old \\ \n  build";
        var payload = Asking(tool, command);

        Assert.Equal(command, AgentHooks.Parse(Protocol.Message("p", "PermissionRequest", payload))!.Command);
        Assert.Null(AgentHooks.Parse(Protocol.Message("p", "PreToolUse", payload))!.Command);
        Assert.Null(AgentHooks.Parse(Protocol.Message("p", "PostToolUse", payload))!.Command);
        Assert.Null(AgentHooks.Parse(Protocol.Message("p", "PermissionRequest", Asking("Read", command)))!.Command);
    }

    [Fact]
    public void An_asked_command_too_long_to_pass_whole_is_not_passed_at_all()
    {
        var command = new string('x', Termilly.Shared.HookMessage.MaxAskedCommand + 1);

        var message = Protocol.Message("p", "PermissionRequest", Asking("Bash", command));

        Assert.Null(AgentHooks.Parse(message)!.Command);
        Assert.DoesNotContain(command[..100], message);
    }

    /// <summary>A PermissionRequest payload of a tool with this command.</summary>
    private static string Asking(string tool, string command) =>
        new JsonObject { ["tool_name"] = tool, ["tool_input"] = new JsonObject { ["command"] = command } }.ToJsonString();

    [Fact]
    public void A_codex_patch_passes_only_the_folders_of_its_files()
    {
        const string patch = "*** Begin Patch\n*** Update File: src/api/a.ts\n@@\n-old secret line\n+new line\n*** Add File: notes.md\n+hello\n*** Update File: src/api/b.ts\n*** Move to: lib/b.ts\n*** Delete File: C:/work/old/c.ts\n*** End Patch";
        var payload = new System.Text.Json.Nodes.JsonObject { ["tool_name"] = "apply_patch", ["cwd"] = "C:/work", ["tool_input"] = new System.Text.Json.Nodes.JsonObject { ["command"] = patch } }.ToJsonString();
        var message = Protocol.Message("p", "PreToolUse", payload, "codex");
        var e = AgentHooks.Parse(message)!;
        Assert.Equal((null, "C:/work", "apply_patch"), (e.File, e.Cwd, e.Tool));
        Assert.Equal(["src/api", ".", "lib", "C:/work/old"], e.Dirs!);
        Assert.DoesNotContain("secret", message); // the patch itself never leaves the hook
        Assert.DoesNotContain("a.ts", message);
        Assert.Empty(Protocol.PatchFolders("no patch here"));
        Assert.Equal(["src"], Protocol.PatchFolders("*** Begin Patch\r\n*** Update File: src/a.ts\r\n*** End Patch"));
    }

    [Fact]
    public void A_command_names_folders_by_its_paths()
    {
        // The command from the bug report: Claude renaming variables with PowerShell, working in its home folder.
        Assert.Contains(@"d:\temp", Protocol.CommandFolders(
            @"$t = [IO.File]::ReadAllText('d:\temp\test.ps1') -replace '\.\\test\.ps1', '.\test_funny.ps1'; [IO.File]::WriteAllText('d:\temp\test_funny.ps1', $t)"));
        // From the third report: Bash moving to the folder first, then naming only the file.
        Assert.Equal(["/d/temp"], Protocol.CommandFolders(@"cd /d/temp && sed -i -e 's/\$allTheApps\b/$everyApp/g' -e 's/\$shy\b/$quiet/g' test.ps1"));
        Assert.Equal(["/d/temp"], Protocol.CommandFolders("cp /d/temp/test.ps1 /d/temp/test_funny2.ps1 && cmp /d/temp/test.ps1 /d/temp/test_funny2.ps1"));
        Assert.Equal([@"D:\proj", @"D:\proj/src/api"], Protocol.CommandFolders(@"Set-Location D:\proj; (Get-Content src/api/a.ts) -replace 'x','y' | Set-Content src/api/a.ts"));
        Assert.Equal(["src", "/c/work"], Protocol.CommandFolders("cp src/a.ts /c/work/b.ts"));
        Assert.Equal([@"C:\Users\me\Documents"], Protocol.CommandFolders(@"Get-ChildItem C:\Users\me\Documents"));
        Assert.Equal(["."], Protocol.CommandFolders("sed -i s/a/b/ notes.md"));
        Assert.Empty(Protocol.CommandFolders("$p.Length; git status"));
        // Linux: absolute paths, and a folder named up to a shell variable (sub$i is a folder under gen); {1..5} reads
        // as a file name, which gives Claude's own folder (".").
        Assert.Equal(["/tmp/proj/gen/sub", "."],
            Protocol.CommandFolders("mkdir -p /tmp/proj/gen/sub{1..5} && for i in 1 2; do echo x > /tmp/proj/gen/sub$i/file$i.txt; done"));
        Assert.Equal(["/home/me/proj/src"], Protocol.CommandFolders("sed -i s/a/b/ /home/me/proj/src/a.ts"));
        Assert.Empty(Protocol.CommandFolders("cmd /c dir")); // cmd's switch, not a folder
        Assert.Equal(Protocol.MaxFolders, Protocol.CommandFolders(string.Join(' ', Enumerable.Range(0, 30).Select(i => $"C:/d{i}/f.txt"))).Count);
    }

    [Theory]
    [InlineData("""{"tool_name":"Read","cwd":"C:/p","tool_input":{"file_path":"C:/p/a.ts"}}""")]
    [InlineData("""{"tool_name":"Grep","cwd":"C:/p","tool_input":{"path":"C:/p","pattern":"secret"}}""")]
    public void Only_edit_tools_report_their_file(string payload)
    {
        var message = Protocol.Message("p", "PostToolUse", payload);
        Assert.Null(AgentHooks.Parse(message)!.File);
        Assert.DoesNotContain("a.ts", message);
        Assert.DoesNotContain("secret", message);
        Assert.DoesNotContain("C:/p", message);
    }

    [Fact]
    public void Notebook_edits_report_the_notebook_path() =>
        Assert.Equal("C:/p/n.ipynb", AgentHooks.Parse(Protocol.Message("p", "PreToolUse",
            """{"tool_name":"NotebookEdit","tool_input":{"notebook_path":"C:/p/n.ipynb","new_source":"x = 1"}}"""))!.File);

    [Fact]
    public void A_path_too_long_to_pass_whole_is_left_out_rather_than_cut()
    {
        var path = "C:/" + new string('a', Protocol.MaxPath);
        Assert.Null(AgentHooks.Parse(Protocol.Message("p", "PostToolUse",
            $$$"""{"tool_name":"Write","tool_input":{"file_path":"{{{path}}}"}}"""))!.File);
    }

    [Fact]
    public void Edit_messages_carry_the_edit_only_when_built_for_it_and_are_capped()
    {
        var multi = """
            {"session_id":"s","tool_name":"MultiEdit","cwd":"C:/p",
             "tool_input":{"file_path":"C:/p/a.ts","edits":[{"old_string":"a","new_string":""},{"old_string":"b","new_string":"c","replace_all":true}]},
             "tool_response":{"originalFile":"a b b"}}
            """;
        var edit = AgentHooks.ParseEdit(Protocol.EditMessage("p", multi))!;
        Assert.Equal(("C:/p/a.ts", "C:/p", "MultiEdit", "a b b", false), (edit.File, edit.Cwd, edit.Tool, edit.Original, edit.Truncated));
        Assert.Equal([new EditReplace("a", "", false), new EditReplace("b", "c", true)], edit.Edits);

        var write = """{"tool_name":"Write","tool_input":{"file_path":"C:/p/big.txt","content":"0123456789"}}""";
        Assert.Equal("0123456789", AgentHooks.ParseEdit(Protocol.EditMessage("p", write))!.Content);
        var cut = AgentHooks.ParseEdit(Protocol.EditMessage("p", write, maxChars: 5))!;
        Assert.Equal((null, true), (cut.Content, cut.Truncated));

        // An ordinary event is not an edit message, and an edit message is not an ordinary event.
        Assert.Null(AgentHooks.ParseEdit(Protocol.Message("p", "PostToolUse", write)));
        Assert.Null(AgentHooks.ParseEdit(Protocol.EditMessage("p", """{"tool_name":"Bash","tool_input":{"command":"ls"}}""")));
    }

    [Fact]
    public void Cut_off_payloads_still_report_the_event() =>
        Assert.Equal(new AgentEvent("p", "PostToolUse", null, null, null, null),
            AgentHooks.Parse(Protocol.Message("p", "PostToolUse", """{"tool_name":"Edit","tool_input":{"file_path":"C:/p/a""")));

    [Fact]
    public void Long_messages_are_cut_and_bad_payloads_still_report_the_event()
    {
        var long_ = new string('x', 2000);
        var e = AgentHooks.Parse(Protocol.Message("p", "Notification", $$"""{"message":"{{long_}}"}"""))!;
        Assert.Equal(Protocol.MaxMessage + 1, e.Message!.Length);

        Assert.Equal(new AgentEvent("p", "Stop", null, null, null, null), AgentHooks.Parse(Protocol.Message("p", "Stop", "not json")));
    }

    [Fact]
    public void A_long_last_reply_comes_whole_beside_its_cut_message()
    {
        var reply = string.Join("\n", Enumerable.Repeat("A line of the agent's reply.", 100));
        var e = AgentHooks.Parse(Protocol.Message("p", "Stop", new JsonObject { ["last_assistant_message"] = reply }.ToJsonString()))!;

        Assert.Equal(Protocol.MaxMessage + 1, e.Message!.Length);
        Assert.Equal(reply, e.Reply);
    }

    [Fact]
    public void A_short_reply_comes_once_and_a_huge_one_is_cut()
    {
        Assert.Null(AgentHooks.Parse(Protocol.Message("p", "Stop", """{"last_assistant_message":"Done."}"""))!.Reply);

        var huge = new string('x', AgentReplies.MaxChars * 2);
        var e = AgentHooks.Parse(Protocol.Message("p", "Stop", $$"""{"last_assistant_message":"{{huge}}"}"""))!;
        Assert.Equal(AgentReplies.MaxChars + 1, e.Reply!.Length);
    }

    [Fact]
    public void A_reply_in_any_script_leaves_the_stop_event_within_a_line()
    {
        // Escaped, each of these takes six characters: the whole of it would be over the app's longest line.
        var reply = new string('\u4e2d', AgentReplies.MaxChars);
        var line = Protocol.Message("p", "Stop", new JsonObject { ["last_assistant_message"] = reply }.ToJsonString());

        Assert.True(Encoding.UTF8.GetByteCount(line) < 64 * 1024);
        var e = AgentHooks.Parse(line)!;
        Assert.Equal("Stop", e.Event);
        Assert.EndsWith("\u2026", e.Reply);
        Assert.True(e.Reply!.Length > Protocol.MaxMessage);
    }

    [Fact]
    public void A_notification_has_no_reply() =>
        Assert.Null(AgentHooks.Parse(Protocol.Message("p", "Notification", $$"""{"message":"{{new string('x', 2000)}}"}"""))!.Reply);

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("not json")]
    [InlineData("""{"v":2,"pane":"p","event":"Stop"}""")]
    [InlineData("""{"v":"1","pane":"p","event":"Stop"}""")]
    [InlineData("""{"v":1,"event":"Stop"}""")]
    [InlineData("""{"v":1,"pane":"p","event":7}""")]
    [InlineData("[1]")]
    public void Anything_else_is_ignored(string? line) => Assert.Null(AgentHooks.Parse(line));

    [Fact]
    public async Task Events_go_through_the_pipe_and_unknown_panes_are_refused()
    {
        var received = new List<AgentEvent>();
        using var hooks = new AgentHooks(e =>
        {
            lock (received)
            {
                received.Add(e);
            }
            return e.Pane == "known";
        }, $"termilly-test-{Guid.NewGuid():N}");

        var ok = await Task.Run(() => Protocol.Send(hooks.PipeName, Protocol.Message("known", "PermissionRequest", """{"tool_name":"Bash"}"""), TimeSpan.FromSeconds(5)));
        var refused = await Task.Run(() => Protocol.Send(hooks.PipeName, Protocol.Message("other", "Stop", null), TimeSpan.FromSeconds(5)));

        Assert.Equal("""{"ok":true}""", ok);
        Assert.Equal("""{"ok":false}""", refused);
        lock (received)
        {
            Assert.Equal("Bash", received.Single(e => e.Pane == "known").Tool);
        }
    }

    [Fact]
    public async Task The_app_asks_for_the_edit_through_its_reply_and_gets_it()
    {
        var edits = new List<EditContent>();
        using var hooks = new AgentHooks(e => e.File is null ? HookReply.Ok : HookReply.SendEdit,
            $"termilly-test-{Guid.NewGuid():N}", edit: e => { lock (edits) { edits.Add(e); } });
        var payload = """{"tool_name":"Write","tool_input":{"file_path":"C:/p/a.txt","content":"hello"}}""";

        var reply = await Task.Run(() => Protocol.Send(hooks.PipeName, Protocol.Message("p", "PostToolUse", payload), TimeSpan.FromSeconds(5)));
        var plain = await Task.Run(() => Protocol.Send(hooks.PipeName, Protocol.Message("p", "Stop", null), TimeSpan.FromSeconds(5)));
        var sent = await Task.Run(() => Protocol.Send(hooks.PipeName, Protocol.EditMessage("p", payload), TimeSpan.FromSeconds(5)));

        Assert.Equal("""{"ok":true,"send":"edit"}""", reply);
        Assert.Equal("""{"ok":true}""", plain);
        Assert.Equal("""{"ok":true}""", sent);
        lock (edits)
        {
            Assert.Equal("hello", edits.Single().Content);
        }
    }

    [Fact]
    public async Task Long_edit_lines_are_read_but_other_long_lines_are_refused()
    {
        var edits = new List<EditContent>();
        var events = 0;
        using var hooks = new AgentHooks(_ => { Interlocked.Increment(ref events); return HookReply.Ok; },
            $"termilly-test-{Guid.NewGuid():N}", edit: e => { lock (edits) { edits.Add(e); } });
        var big = new string('x', 2 << 20);
        var write = $$$"""{"tool_name":"Write","tool_input":{"file_path":"C:/p/a.txt","content":"{{{big}}}"}}""";

        var sent = await Task.Run(() => Protocol.Send(hooks.PipeName, Protocol.EditMessage("p", write), TimeSpan.FromSeconds(10)));
        var tooLong = await Task.Run(() => Protocol.Send(hooks.PipeName,
            Protocol.Message("p", "Notification", null).Replace("}", $",\"padding\":\"{new string('y', 100_000)}\"}}"), TimeSpan.FromSeconds(5)));

        Assert.Equal("""{"ok":true}""", sent);
        Assert.NotEqual("""{"ok":true}""", tooLong); // refused: the helper sees {"ok":false} or, still writing, nothing
        Assert.Equal(0, events);
        lock (edits)
        {
            Assert.Equal(big.Length, edits.Single().Content!.Length);
        }
    }

    [Fact]
    public void Without_termilly_the_helper_gives_up_quickly() =>
        Assert.Null(Protocol.Send($"termilly-test-{Guid.NewGuid():N}", "{}", TimeSpan.FromMilliseconds(300)));

    // ---- The claude shim ----

    [Fact]
    public void The_shim_finds_the_real_claude_after_itself()
    {
        var shim = Directory.CreateDirectory(Path.Combine(_dir, "agent")).FullName;
        var npm = Directory.CreateDirectory(Path.Combine(_dir, "npm")).FullName;
        var native = Directory.CreateDirectory(Path.Combine(_dir, "native")).FullName;
        File.WriteAllText(Path.Combine(shim, "claude.exe"), "");
        File.WriteAllText(Path.Combine(npm, "claude.cmd"), "");
        File.WriteAllText(Path.Combine(npm, "claude.ps1"), "");
        File.WriteAllText(Path.Combine(native, "claude.exe"), "");

        Assert.Equal(Path.Combine(npm, "claude.cmd"), Shim.FindReal("claude", $"{shim};{npm};{native}", ".COM;.EXE;.CMD", shim + "\\"));
        Assert.Equal(Path.Combine(native, "claude.exe"), Shim.FindReal("claude", $"\"{shim}\";;{native}", null, shim));
        Assert.Null(Shim.FindReal("claude", shim, ".EXE", shim));
        Assert.Null(Shim.FindReal("claude", $"{shim};{npm}", ".PS1", shim)); // a script would need PowerShell
    }

    [Fact]
    public void The_shim_skips_another_termillys_shim_so_a_termilly_inside_a_termilly_does_not_loop()
    {
        var shim = Directory.CreateDirectory(Path.Combine(_dir, "agent")).FullName;
        var outer = Directory.CreateDirectory(Path.Combine(_dir, "outer-agent")).FullName;
        var native = Directory.CreateDirectory(Path.Combine(_dir, "native")).FullName;
        File.WriteAllText(Path.Combine(shim, "claude.exe"), "");
        File.WriteAllText(Path.Combine(outer, "claude.exe"), "");
        File.WriteAllText(Path.Combine(outer, "termilly-hook.exe"), "");
        File.WriteAllText(Path.Combine(native, "claude.exe"), "");

        Assert.Equal(Path.Combine(native, "claude.exe"), Shim.FindReal("claude", $"{shim};{outer};{shim};{native}", ".EXE", shim));
        Assert.Null(Shim.FindReal("claude", $"{shim};{outer}", ".EXE", shim));
    }

    [Fact]
    public void An_agent_off_path_is_found_in_the_places_after_path()
    {
        var shim = Directory.CreateDirectory(Path.Combine(_dir, "agent")).FullName;
        var onPath = Directory.CreateDirectory(Path.Combine(_dir, "on-path")).FullName;
        var saved = Directory.CreateDirectory(Path.Combine(_dir, "saved-path")).FullName;
        File.WriteAllText(Path.Combine(shim, "codex.exe"), "");
        File.WriteAllText(Path.Combine(saved, "codex.cmd"), "");
        var places = new agent::Termilly.Shared.AgentPlaces([saved], []);

        Assert.Null(Shim.FindReal("codex", shim, ".EXE;.CMD", shim));
        Assert.Equal(Path.Combine(saved, "codex.cmd"), Shim.FindReal("codex", shim, ".EXE;.CMD", shim, places));
        // PATH still comes first: the agent the shell would start.
        File.WriteAllText(Path.Combine(onPath, "codex.exe"), "");
        Assert.Equal(Path.Combine(onPath, "codex.exe"), Shim.FindReal("codex", $"{shim};{onPath}", ".EXE;.CMD", shim, places));
    }

    [Fact]
    public void A_winget_package_without_its_alias_is_found_by_its_platform_named_program()
    {
        var packages = Directory.CreateDirectory(Path.Combine(_dir, "Packages")).FullName;
        var codex = Directory.CreateDirectory(Path.Combine(packages, "OpenAI.Codex_Microsoft.Winget.Source_8wekyb3d8bbwe")).FullName;
        File.WriteAllText(Path.Combine(codex, "codex-command-runner.exe"), "");
        File.WriteAllText(Path.Combine(codex, "codex-windows-sandbox-setup.exe"), "");
        Assert.Null(agent::Termilly.Shared.AgentLookup.FindPackaged("codex", [packages])); // its helpers aren't codex

        File.WriteAllText(Path.Combine(codex, "codex-x86_64-pc-windows-msvc.exe"), "");
        Assert.Equal(Path.Combine(codex, "codex-x86_64-pc-windows-msvc.exe"), agent::Termilly.Shared.AgentLookup.FindPackaged("codex", [packages]));
        Assert.Null(agent::Termilly.Shared.AgentLookup.FindPackaged("claude", [packages]));
        Assert.Null(agent::Termilly.Shared.AgentLookup.FindPackaged("codex", [Path.Combine(_dir, "missing")]));
        Assert.Null(agent::Termilly.Shared.AgentLookup.FindPackaged("codex", [packages], codex)); // the shim's own folder

        // Another package's program of the same name isn't Codex.
        var other = Directory.CreateDirectory(Path.Combine(packages, "Another.Tool_8wekyb3d8bbwe")).FullName;
        File.WriteAllText(Path.Combine(other, "claude.exe"), "");
        Assert.Null(agent::Termilly.Shared.AgentLookup.FindPackaged("claude", [packages]));

        // A codex.exe of its own (a later release, or a link made by hand) is taken first.
        File.WriteAllText(Path.Combine(codex, "codex.exe"), "");
        Assert.Equal(Path.Combine(codex, "codex.exe"), agent::Termilly.Shared.AgentLookup.FindPackaged("codex", [packages]));
    }

    [Fact]
    public void Saved_path_folders_have_their_variables_expanded()
    {
        var profile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        Assert.Equal([Path.Combine(profile, ".local", "bin"), @"C:\Tools"],
            agent::Termilly.Shared.AgentPlaces.PathFolders(@"%USERPROFILE%\.local\bin;; ""C:\Tools"" "));
    }

    [Fact]
    public void Terminals_get_the_agent_folder_first_on_their_own_path()
    {
        var vars = SessionLaunch.WithAgent(
            new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) { ["path"] = @"C:\tools" }, "p", "pipe", "s", @"C:\app\agent");
        Assert.Equal(@"C:\app\agent;C:\tools", vars["PATH"]);
    }
}
