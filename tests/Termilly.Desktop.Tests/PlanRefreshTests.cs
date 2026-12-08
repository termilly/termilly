using System.Text;
using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Platform;
using Termilly.Desktop.Services;
using Termilly.Shared;

namespace Termilly.Desktop.Tests;

/// <summary>Claude's limits are asked for with a tiny prompt only when the account has a plan that has limits.</summary>
public class PlanRefreshTests
{
    private const string Claude = "/fake/claude";
    private const string Subscribed = """{ "loggedIn": true, "authMethod": "claude.ai", "apiProvider": "firstParty", "subscriptionType": "max" }""";
    private const string ApiKey = """{ "loggedIn": true, "authMethod": "api_key", "apiProvider": "firstParty" }""";
    private const string Bedrock = """{ "loggedIn": true, "authMethod": "third_party", "apiProvider": "bedrock" }""";
    /// <summary>`claude setup-token`'s token is a subscription's, but names no plan.</summary>
    private const string LongLivedToken = """{ "loggedIn": true, "authMethod": "oauth_token", "apiProvider": "firstParty" }""";
    private const string SignedOut = """{ "loggedIn": false }""";
    private const string EmptyProvider = """{ "loggedIn": true, "authMethod": "oauth_token", "apiProvider": " " }""";

    [Theory]
    [InlineData(ApiKey)]
    [InlineData(Bedrock)]
    public async Task Billed_per_prompt_no_prompt_is_paid_for(string status)
    {
        var runner = new AuthStatusRunner(new ProcessResult(0, Encoding.UTF8.GetBytes(status), "", false));
        await NewHandler(runner).RefreshAsync(AgentKinds.Claude);
        Assert.Equal(0, runner.Prompts);
    }

    [Theory]
    [InlineData(Subscribed)]
    [InlineData(LongLivedToken)]
    [InlineData(SignedOut)]
    [InlineData("{}")]
    public async Task Otherwise_the_limits_are_asked_for_as_before(string status)
    {
        var runner = new AuthStatusRunner(new ProcessResult(0, Encoding.UTF8.GetBytes(status), "", false));
        await NewHandler(runner).RefreshAsync(AgentKinds.Claude);
        Assert.Equal(1, runner.Prompts);
    }

    [Fact]
    public async Task When_the_sign_in_cant_be_read_they_are_asked_for_as_before()
    {
        var runner = new AuthStatusRunner(new ProcessResult(1, [], "unknown command", false));
        await NewHandler(runner).RefreshAsync(AgentKinds.Claude);
        Assert.Equal(1, runner.Prompts);
    }

    [Fact]
    public async Task A_failed_sign_in_check_is_never_taken_at_its_word()
    {
        var runner = new AuthStatusRunner(new ProcessResult(1, Encoding.UTF8.GetBytes(ApiKey), "failed", false));
        await NewHandler(runner).RefreshAsync(AgentKinds.Claude);
        Assert.Equal(1, runner.Prompts);
    }

    [Fact]
    public async Task An_empty_provider_is_not_taken_for_another_one()
    {
        var runner = new AuthStatusRunner(new ProcessResult(0, Encoding.UTF8.GetBytes(EmptyProvider), "", false));
        await NewHandler(runner).RefreshAsync(AgentKinds.Claude);
        Assert.Equal(1, runner.Prompts);
    }

    [Fact]
    public async Task An_agent_with_no_limits_to_ask_for_never_costs_a_claude_prompt()
    {
        var runner = new AuthStatusRunner(new ProcessResult(0, Encoding.UTF8.GetBytes(Subscribed), "", false));
        await NewHandler(runner).RefreshAsync("something");
        await NewHandler(runner).RefreshAsync(AgentKinds.Codex);
        Assert.Equal(0, runner.Prompts);
    }

    private static PlanRefreshHandler NewHandler(IProcessRunner runner) =>
        new(new Settings(), [new ClaudePlanRefresh(new PageChannel(new Sink()), runner, null!, new OnlyClaude(), new ClaudePlan(runner))]);

    /// <summary>Answers `claude auth status` with its result; counts every other run (the limits prompt).</summary>
    private sealed class AuthStatusRunner(ProcessResult authStatus) : IProcessRunner
    {
        public int Prompts { get; private set; }

        public ProcessResult Run(ProcessRequest request)
        {
            if (request.Arguments is ["auth", "status"])
            {
                return authStatus;
            }
            Prompts++;
            return new ProcessResult(0, [], "", false);
        }

        public Task<ProcessResult> RunAsync(ProcessRequest request, CancellationToken cancel = default) => Task.FromResult(Run(request));
    }

    private sealed class OnlyClaude : IInstalledAgents
    {
        public string? Find(string agent) => agent == AgentKinds.Claude ? Claude : null;
    }

    private sealed class Settings : ISettingsStore
    {
        public AppSettings Current { get; } = new();

        public event Action<SettingsSaved>? Saved
        {
            add { }
            remove { }
        }

        public void Save(AppSettings settings)
        {
        }
    }

    private sealed class Sink : IPageSink
    {
        public void Send(string json)
        {
        }
    }
}
