using System.Text;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Tests;

public sealed class ClaudeAgentsPollerTests
{
    [Fact]
    public void Agents_json_is_read_and_incomplete_entries_skipped()
    {
        var agents = ClaudeAgentsPoller.ParseAgents("""
            [
              {"pid":28280,"cwd":"C:\\p","kind":"interactive","sessionId":"s1","name":"proj","status":"waiting","waitingFor":"permission prompt"},
              {"pid":10700,"kind":"background","sessionId":"s2","status":"busy","state":"working"},
              {"kind":"interactive","sessionId":"no-pid","status":"idle"},
              {"pid":5,"status":"idle"},
              "junk"
            ]
            """);

        Assert.Equal([new ClaudeAgent(28280, "s1", "waiting", "permission prompt"), new ClaudeAgent(10700, "s2", "busy", null)], agents);
        Assert.Empty(ClaudeAgentsPoller.ParseAgents("{}"));
    }

    [Theory]
    [InlineData(null, "idle", "idle")]
    [InlineData(null, "busy", "working")]
    [InlineData("idle", "waiting", "needs-input")]
    [InlineData("working", "idle", "done")]
    [InlineData("needs-input", "idle", "done")]
    [InlineData("done", "idle", "done")]
    [InlineData("working", "sleeping", null)]
    public void Status_becomes_an_agent_state(string? before, string status, string? expected) =>
        Assert.Equal(expected, ClaudeAgentsPoller.NextState(before, status));

    [Fact]
    public void Sessions_belong_to_the_terminal_whose_processes_include_them()
    {
        // Terminal a: pwsh 100 → claude shim 200 → claude 300. Terminal b: cmd 400. 900 is elsewhere.
        List<ProcessEntry> all =
        [
            new(100, 1, "pwsh.exe"), new(101, 100, "OpenConsole.exe"), new(200, 100, "claude.exe"), new(300, 200, "claude.exe"),
            new(400, 1, "cmd.exe"), new(900, 1, "claude.exe"),
        ];
        var terminals = new Dictionary<string, HashSet<int>>
        {
            ["a"] = ClaudeAgentsPoller.Descendants(all, 100).Select(p => p.Id).ToHashSet(),
            ["b"] = ClaudeAgentsPoller.Descendants(all, 400).Select(p => p.Id).ToHashSet(),
        };

        var matched = ClaudeAgentsPoller.Match(terminals, [new ClaudeAgent(300, "s", "busy", null), new ClaudeAgent(900, "x", "busy", null)]).ToList();

        Assert.Equal([101, 200, 300], terminals["a"].Order());
        Assert.Equal(("a", "s"), (matched.Single().Terminal, matched.Single().Agent.SessionId));
    }

    [Fact]
    public void Descendants_survive_a_parent_loop_from_reused_ids() =>
        Assert.Equal([200], ClaudeAgentsPoller.Descendants([new(200, 100, "a.exe"), new(100, 200, "b.exe")], 100).Select(p => p.Id));

    private const int FirstClaude = 300;
    private const int SecondClaude = 500;

    /// <summary>Two terminals, a claude in each: a poller that only looks when the test says so, and what it reported.</summary>
    private static (ClaudeAgentsPoller Poller, List<(string Terminal, string State)> Reported, Action Look) TwoTerminals(string firstSession, string secondSession)
    {
        var listed = $$"""
            [
              {"pid":{{FirstClaude}},"sessionId":"{{firstSession}}","status":"idle"},
              {"pid":{{SecondClaude}},"sessionId":"{{secondSession}}","status":"idle"}
            ]
            """;
        var reported = new List<(string, string)>();
        // Its own timer finds no processes to read, so only the test's looks count.
        var poller = new ClaudeAgentsPoller(new ListedAgents(listed), () => throw new InvalidOperationException(),
            (terminal, state, _, _) => reported.Add((terminal, state)), "claude");
        var roots = new Dictionary<string, int> { ["a"] = 100, ["b"] = 400 };
        return (poller, reported, () => poller.Look(new() { ["a"] = [FirstClaude], ["b"] = [SecondClaude] }, roots));
    }

    [Fact]
    public void A_session_open_in_two_terminals_stays_in_the_one_no_hook_reports_from()
    {
        var (poller, reported, look) = TwoTerminals("s", "s");
        using var _ = poller;
        look();
        Assert.Equal([("a", AgentStates.Idle), ("b", AgentStates.Idle)], reported);

        poller.Hooked("a", ended: false);
        look();

        Assert.Equal(2, reported.Count); // b's claude still runs: it didn't exit
    }

    [Fact]
    public void A_session_another_terminals_hooks_reported_first_is_still_found_here()
    {
        var (poller, reported, look) = TwoTerminals("s", "s");
        using var _ = poller;
        poller.Hooked("a", ended: false);

        look();

        Assert.Equal([("b", AgentStates.Idle)], reported);
    }

    [Fact]
    public void A_terminal_whose_hooks_take_over_is_neither_polled_nor_said_to_have_exited()
    {
        var (poller, reported, look) = TwoTerminals("s1", "s2");
        using var _ = poller;
        look();
        poller.Hooked("a", ended: false);

        look();

        Assert.Equal([("a", AgentStates.Idle), ("b", AgentStates.Idle)], reported);
    }

    /// <summary>Claude Code answering `claude agents --json`.</summary>
    private sealed class ListedAgents(string json) : IProcessRunner
    {
        public ProcessResult Run(ProcessRequest request) => new(0, Encoding.UTF8.GetBytes(json), "", false);

        public Task<ProcessResult> RunAsync(ProcessRequest request, CancellationToken cancel = default) => Task.FromResult(Run(request));
    }
}
