extern alias agent;

using System.IO;
using System.Runtime.CompilerServices;
using agent::Termilly.Agent;
using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;
using Termilly.Shared;

namespace Termilly.Desktop.Tests;

/// <summary>The agents Termilly knows, and that one without a feature goes without it rather than getting Claude Code's.</summary>
public sealed class AgentDefinitionsTests
{
    [Fact]
    public void No_agent_named_is_claude_code_and_an_unknown_one_is_none()
    {
        Assert.Same(AgentDefinitions.Claude, AgentDefinitions.Named(null));
        Assert.Same(AgentDefinitions.Codex, AgentDefinitions.Named("codex"));
        Assert.Null(AgentDefinitions.Named("something"));
        Assert.Null(AgentDefinitions.Find(null));
        Assert.Same(AgentDefinitions.Codex, AgentDefinitions.Find("CODEX"));
    }

    [Fact]
    public void The_helper_can_start_every_agent() =>
        Assert.Equal(AgentDefinitions.All.Select(a => a.Id), HelperAgents.All.Select(a => a.Definition.Id));

    [Fact]
    public void Every_agent_is_found_where_npm_puts_it()
    {
        var folder = Directory.CreateTempSubdirectory("termilly-agents-").FullName;
        try
        {
            foreach (var agent in AgentDefinitions.All)
            {
                Assert.Null(SessionProfiles.FindAgent(agent.Id, folder));
                var program = Path.Combine(folder, OperatingSystem.IsWindows() ? agent.Id + ".cmd" : agent.Id);
                File.WriteAllText(program, "");
                if (!OperatingSystem.IsWindows())
                {
                    File.SetUnixFileMode(program, UnixFileMode.UserRead | UnixFileMode.UserExecute);
                }
                Assert.Equal(program, SessionProfiles.FindAgent(agent.Id, folder));
            }
        }
        finally
        {
            Directory.Delete(folder, recursive: true);
        }
    }

    private static readonly AgentLaunch Launch = new("settings", "hook", "cli", OperatingSystem.IsWindows());

    private static readonly AgentLaunch CopilotLaunch = new(Path.Combine("data", "agent", "claude-settings.json"), "hook", "cli", OperatingSystem.IsWindows());

    [Fact]
    public void Copilot_gets_termillys_hooks_and_mcp_server_for_its_run()
    {
        var folder = Path.Combine("data", "agent");
        var args = new CopilotStarter(_ => true).Arguments(CopilotLaunch with { UserArguments = ["--model", "gpt-5.5"] });
        Assert.Equal(["--plugin-dir", Path.Combine(folder, "copilot-plugin"), "--additional-mcp-config", "@" + Path.Combine(folder, "copilot-mcp.json"),
            "--allow-tool", "termilly", "--no-ask-user"], args);
        Assert.Empty(((IAgentStarter)new CopilotStarter(_ => true)).Variables(CopilotLaunch));
    }

    [Fact]
    public void Copilot_asks_through_notify_user_and_its_own_switch_is_not_given_twice()
    {
        var args = new CopilotStarter(_ => true).Arguments(CopilotLaunch with { UserArguments = ["--no-ask-user"] });
        Assert.DoesNotContain("--no-ask-user", args);
    }

    [Fact]
    public void Copilot_gets_only_what_termilly_wrote()
    {
        var args = new CopilotStarter(path => path.EndsWith("copilot-plugin", StringComparison.Ordinal)).Arguments(CopilotLaunch);
        Assert.Equal(["--plugin-dir", Path.Combine("data", "agent", "copilot-plugin")], args);
        Assert.Empty(new CopilotStarter(_ => false).Arguments(CopilotLaunch));
    }

    [Theory]
    [InlineData("login")]
    [InlineData("update")]
    [InlineData("mcp")]
    public void Copilots_own_commands_get_nothing(string command) =>
        Assert.Empty(new CopilotStarter(_ => true).Arguments(CopilotLaunch with { UserArguments = [command] }));

    [Fact]
    public void Copilots_permission_request_gets_claude_codes_fields()
    {
        var read = new CopilotEvents().Read("PermissionRequest",
            """{"hookName":"permissionRequest","sessionId":"s1","toolName":"powershell","toolInput":{"command":"echo hi"},"cwd":"C:\\w"}""")!;
        var fields = System.Text.Json.Nodes.JsonNode.Parse(read.Payload!)!.AsObject();
        Assert.Equal("s1", (string?)fields["session_id"]);
        Assert.Equal("powershell", (string?)fields["tool_name"]);
        Assert.Equal("echo hi", (string?)fields["tool_input"]!["command"]);
        Assert.Equal("PermissionRequest", (string?)fields["hook_event_name"]);
        Assert.Null(fields["sessionId"]);
    }

    [Fact]
    public void Copilots_permission_request_for_termillys_own_tools_is_left_out() =>
        Assert.Null(new CopilotEvents().Read("PermissionRequest",
            """{"sessionId":"s1","toolName":"termilly/notify_user","toolInput":{"question":"Go on?"}}"""));

    [Fact]
    public void Copilots_other_events_pass_as_they_come_and_a_subagents_are_left_out()
    {
        const string Stop = """{"hook_event_name":"Stop","session_id":"s1"}""";
        Assert.Equal(Stop, new CopilotEvents().Read("Stop", Stop)!.Payload);
        Assert.Null(new CopilotEvents().Read("PreToolUse", """{"session_id":"s1","agent_id":"a1","tool_name":"Bash"}"""));
    }

    private const string Colours = "\"theme\":{\"name\":\"system\"}";
    private const string OneSession = "\"tabs\":{\"mode\":\"off\"}";

    /// <summary>OpenCode takes the terminal's colours and one session a terminal, except for what the user set or Termilly can't tell.</summary>
    [Theory]
    [InlineData(null, $"{{{Colours},{OneSession}}}")]
    [InlineData("{}", $"{{{Colours},{OneSession}}}")]
    [InlineData("""{ "mouse": false, }""", $"{{{Colours},{OneSession}}}")]
    [InlineData("""{ /* mine */ "theme": { "name": "nord" } }""", $"{{{OneSession}}}")]
    [InlineData("""{ "tabs": { "mode": "on" } }""", $"{{{Colours}}}")]
    [InlineData("""{ "theme": {}, "tabs": {} }""", null)]
    [InlineData("not json", null)]
    public void OpenCode_gets_the_terminals_colours_and_no_tabs_unless_the_user_set_them(string? file, string? settings)
    {
        var asked = "";
        var starter = new OpenCodeStarter(name => name == "XDG_CONFIG_HOME" ? "config" : null, path => { asked = path; return file; }, _ => null);
        Assert.Equal(settings, starter.Variables(Launch).GetValueOrDefault("OPENCODE_CLI_CONFIG_CONTENT"));
        Assert.Equal(Path.Combine("config", "opencode", "cli.json"), asked);
    }

    [Fact]
    public void OpenCode_settings_the_user_gives_in_the_variable_stay() =>
        Assert.False(new OpenCodeStarter(name => name == "OPENCODE_CLI_CONFIG_CONTENT" ? "{}" : null, _ => null, _ => null).Variables(Launch).ContainsKey("OPENCODE_CLI_CONFIG_CONTENT"));

    /// <summary>An OpenCode session runs on a server of its own, which reads Termilly's MCP server from the config variable.</summary>
    [Theory]
    [InlineData("")]
    [InlineData("--continue")]
    [InlineData("run|Fix it")]
    [InlineData("mini")]
    [InlineData(@"C:\work")]
    public void An_opencode_session_gets_termillys_mcp_server(string words)
    {
        var starter = new OpenCodeStarter(_ => null, _ => null, _ => null);
        var launch = Launch with { UserArguments = words.Split('|', StringSplitOptions.RemoveEmptyEntries) };
        Assert.Equal(["--standalone"], starter.Arguments(launch));
        var config = System.Text.Json.Nodes.JsonNode.Parse(starter.Variables(launch)["OPENCODE_CONFIG_CONTENT"])!;
        Assert.Equal("cli", (string?)config["mcp"]!["termilly"]!["command"]![0]);
        Assert.Equal("mcp", (string?)config["mcp"]!["termilly"]!["command"]![1]);
        Assert.Equal("local", (string?)config["mcp"]!["termilly"]!["type"]);
    }

    /// <summary>
    /// An OpenCode that doesn't know --standalone (1.19.6) would print its help and quit: it starts without it, still with
    /// Termilly's MCP server in its config variable, which its own server reads.
    /// </summary>
    [Fact]
    public void An_opencode_without_standalone_starts_without_it_and_still_gets_termillys_mcp_server()
    {
        string? asked = null;
        var starter = new OpenCodeStarter(_ => null, _ => null, _ => null, (_, program) => { asked = program; return false; });
        var launch = Launch with { Agent = "/usr/local/bin/opencode", UserArguments = [] };
        Assert.Empty(starter.Arguments(launch));
        Assert.Equal("/usr/local/bin/opencode", asked);
        Assert.Contains("termilly", starter.Variables(launch)["OPENCODE_CONFIG_CONTENT"], StringComparison.Ordinal);
        Assert.Equal(["--standalone"], new OpenCodeStarter(_ => null, _ => null, _ => null, (_, _) => true).Arguments(launch));
    }

    [Theory]
    [InlineData("models")]
    [InlineData("auth")]
    [InlineData("upgrade")]
    public void Opencodes_other_commands_get_no_server(string command)
    {
        var starter = new OpenCodeStarter(_ => null, _ => null, _ => null);
        Assert.Empty(starter.Arguments(Launch with { UserArguments = [command] }));
        Assert.False(starter.Variables(Launch with { UserArguments = [command] }).ContainsKey("OPENCODE_CONFIG_CONTENT"));
    }

    /// <summary>OpenCode's command takes no model or read-only: what Termilly put in the terminal goes to its config.</summary>
    [Fact]
    public void An_opencode_session_gets_the_model_and_plan_agent_its_terminal_says()
    {
        var values = new Dictionary<string, string> { ["TERMILLY_AGENT_MODEL"] = "opencode/big-pickle", ["TERMILLY_AGENT_READ_ONLY"] = "1" };
        var config = System.Text.Json.Nodes.JsonNode.Parse(new OpenCodeStarter(values.GetValueOrDefault, _ => null, _ => null).Variables(Launch)["OPENCODE_CONFIG_CONTENT"])!;
        Assert.Equal("opencode/big-pickle", (string?)config["model"]);
        Assert.Equal("plan", (string?)config["default_agent"]);
        var plain = System.Text.Json.Nodes.JsonNode.Parse(new OpenCodeStarter(_ => null, _ => null, _ => null).Variables(Launch)["OPENCODE_CONFIG_CONTENT"])!;
        Assert.Null(plain["model"]);
        Assert.Null(plain["default_agent"]);
    }

    /// <summary>
    /// The user's own config variable keeps all it says; Termilly's server, and a Reviewer's plan agent and model, are
    /// added to it, so a read-only member stays read-only whatever the user set.
    /// </summary>
    [Fact]
    public void Opencodes_config_variable_of_the_users_own_gets_termillys_part_too()
    {
        var values = new Dictionary<string, string>
        {
            ["OPENCODE_CONFIG_CONTENT"] = """{"theme":"mine","default_agent":"build","mcp":{"other":{"type":"local","command":["x"]}}}""",
            ["TERMILLY_AGENT_READ_ONLY"] = "1",
        };
        var starter = new OpenCodeStarter(values.GetValueOrDefault, _ => null, _ => null);
        Assert.Equal(["--standalone"], starter.Arguments(Launch));
        var config = System.Text.Json.Nodes.JsonNode.Parse(starter.Variables(Launch)["OPENCODE_CONFIG_CONTENT"])!;
        Assert.Equal("mine", (string?)config["theme"]);
        Assert.Equal("plan", (string?)config["default_agent"]);
        Assert.NotNull(config["mcp"]!["other"]);
        Assert.NotNull(config["mcp"]!["termilly"]);
    }

    /// <summary>OpenCode has no hooks to give it its guides with: they're a file its config names, after the user's own.</summary>
    [Fact]
    public void An_opencode_session_reads_its_guides_besides_the_users_instructions()
    {
        static System.Text.Json.Nodes.JsonNode? Instructions(string? own, string? guides) =>
            System.Text.Json.Nodes.JsonNode.Parse(new OpenCodeStarter(name => name == "OPENCODE_CONFIG_CONTENT" ? own : null, _ => null, _ => guides).Variables(Launch)["OPENCODE_CONFIG_CONTENT"])!["instructions"];

        Assert.Equal("""["guides.md"]""", Instructions(null, "guides.md")!.ToJsonString());
        Assert.Equal("""["mine.md","guides.md"]""", Instructions("""{"instructions":["mine.md"]}""", "guides.md")!.ToJsonString());
        Assert.Null(Instructions(null, null));
    }

    /// <summary>A variable that isn't a JSON object can't be added to: it stays as the user set it, and OpenCode says what's wrong.</summary>
    [Fact]
    public void Opencodes_config_variable_that_isnt_json_stays_as_it_is()
    {
        var starter = new OpenCodeStarter(name => name == "OPENCODE_CONFIG_CONTENT" ? "not json" : null, _ => null, _ => null);
        Assert.Empty(starter.Arguments(Launch));
        Assert.False(starter.Variables(Launch).ContainsKey("OPENCODE_CONFIG_CONTENT"));
    }

    /// <summary>An agent's shim is the helper under its name: each build and the Linux package must have it.</summary>
    [Theory]
    [InlineData("src/Termilly.Desktop/Termilly.Desktop.csproj", @"agent\{0}.exe")]
    [InlineData("src/Termilly.Linux/Termilly.Linux.csproj", "agent/{0}\"")]
    [InlineData("installer/linux/build-deb.sh", "agent/{0} ")]
    [InlineData("installer/mac/build-app.sh", " {0} ")]
    public void Every_agent_has_its_shim_in_the_builds(string file, string mark)
    {
        var text = File.ReadAllText(Path.Combine(Repository(), file));
        Assert.All(AgentDefinitions.All, a => Assert.Contains(string.Format(null, mark, a.Id), text));
    }

    private static string Repository([CallerFilePath] string here = "") => Path.GetFullPath(Path.Combine(Path.GetDirectoryName(here)!, "..", ".."));

    private sealed class NoRepeat : IRepeating
    {
        public void Start(TimeSpan every) { }
        public void Stop() { }
        public void Dispose() { }
    }

    [Fact]
    public void The_compact_view_of_an_agent_it_cant_read_stays_empty()
    {
        var sent = new List<ToPage.CompactLines>();
        var asked = new List<string>();
        using var feed = new CompactFeed(sent.Add, (_, agent) => { asked.Add(agent); return null; }, _ => new NoRepeat());
        feed.Watch(new FromPage.CompactWatch("p1", "s1", "something"));
        feed.Watch(new FromPage.CompactWatch("p2", "s2", "codex"));
        feed.Watch(new FromPage.CompactWatch("p3", "s3"));
        feed.Tick();
        feed.Tick();
        Assert.Equal(["codex", "claude"], asked); // never Claude Code's files for an agent it doesn't know
        Assert.Equal([("p1", 0), ("p2", 0), ("p3", 0)], sent.Select(m => (m.Id, m.Lines.Count)));
    }

    [Fact]
    public void Every_agents_sessions_are_read_once()
    {
        var readers = AgentSessionReaders.ForThisUser(new ClaudeTaskOutput(), new Services.ProcessRunner(), new Services.InstalledAgents());
        Assert.Equal(readers.All.Count, readers.All.DistinctBy(a => a.Agent.Id).Count());
        Assert.NotNull(readers.Of("claude")?.Compact);
        Assert.NotNull(readers.Of("codex")?.Compact);
        // Every agent's status bar has its session: Copilot's from its events, OpenCode's from its export.
        Assert.All(["claude", "codex", "copilot", "opencode"], id => Assert.NotNull(readers.Of(id)?.Usage));
        Assert.Null(readers.Of("something"));
    }
}
