using System.Collections.Concurrent;
using System.Text;
using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Platform;
using Termilly.Desktop.Services;
using Termilly.Shared;

namespace Termilly.Desktop.Tests;

/// <summary>An agent terminal's name is asked of its own agent, cheaply, and only when the setting is on.</summary>
public class TaskNamesTests
{
    private const string Subscribed = """{ "loggedIn": true, "authMethod": "claude.ai", "apiProvider": "firstParty", "subscriptionType": "max" }""";
    private const string ApiKey = """{ "loggedIn": true, "authMethod": "api_key", "apiProvider": "firstParty" }""";
    private const string Prompt = "Fix the login page so it remembers the user";
    private static readonly TaskTopic First = new(null, [Prompt]);
    private const string CodexOnPlan = "Logged in using ChatGPT";
    private const string CodexApiKey = "Logged in using an API key - sk-proj-***";

    [Fact]
    public async Task Claude_is_asked_with_Haiku_and_the_prompts_as_its_input()
    {
        var runner = new AgentRunner(Subscribed, "Fix Login Memory\n");
        var name = await NewNamer(runner).NameAsync(AgentKinds.Claude, First);
        Assert.Equal("Fix Login Memory", name);
        var asked = Assert.Single(runner.Asked);
        Assert.Equal(QuietAgent.ClaudeArgs, asked.Arguments);
        Assert.Equal(AgentTaskNamer.Instruction + AgentTaskNamer.RequestsHeading + "\n1. " + Prompt, asked.Input);
    }

    [Fact]
    public async Task Later_prompts_are_sent_with_the_name_so_far_oldest_first()
    {
        var runner = new AgentRunner(Subscribed, "Login memory and tests");
        var topic = new TaskTopic("Login memory fix", [Prompt, "Now write\nthe tests", "  "]);
        Assert.Equal("Login memory and tests", await NewNamer(runner).NameAsync(AgentKinds.Claude, topic));
        Assert.Equal(AgentTaskNamer.Instruction + AgentTaskNamer.CurrentNameHeading + "Login memory fix" + AgentTaskNamer.RequestsHeading
            + "\n1. " + Prompt + "\n2. Now write the tests", Assert.Single(runner.Asked).Input);
    }

    [Fact]
    public async Task Only_the_last_prompts_are_sent()
    {
        var runner = new AgentRunner(Subscribed, "Steps");
        var prompts = Enumerable.Range(1, AgentTaskNamer.MaxPrompts + 2).Select(i => $"step {i}").ToList();
        await NewNamer(runner).NameAsync(AgentKinds.Claude, new TaskTopic(null, prompts));
        var input = Assert.Single(runner.Asked).Input!;
        var expected = string.Concat(Enumerable.Range(3, AgentTaskNamer.MaxPrompts).Select((step, i) => $"\n{i + 1}. step {step}"));
        Assert.EndsWith(AgentTaskNamer.RequestsHeading + expected, input, StringComparison.Ordinal);
    }

    [Fact]
    public async Task An_agent_that_goes_on_to_answer_gives_its_first_line_as_the_name()
    {
        var runner = new AgentRunner(Subscribed, "Release notes for 1.11.0\n\nI can't write these yet. Where is the project?");
        Assert.Equal("Release notes for 1.11.0", await NewNamer(runner).NameAsync(AgentKinds.Claude, new TaskTopic(null, ["what would be the release notes for 1.11.0 ?"])));
    }

    [Fact]
    public async Task Billed_per_prompt_Claude_isnt_asked()
    {
        var runner = new AgentRunner(ApiKey, "Fix Login");
        Assert.Null(await NewNamer(runner).NameAsync(AgentKinds.Claude, First));
        Assert.Empty(runner.Asked);
    }

    [Fact]
    public async Task Codex_is_asked_by_codex_exec_reading_only()
    {
        var runner = new AgentRunner(Subscribed, "Login Fix");
        Assert.Equal("Login Fix", await NewNamer(runner).NameAsync(AgentKinds.Codex, First));
        Assert.Equal(QuietAgent.CodexArgs, Assert.Single(runner.Asked).Arguments);
    }

    [Fact]
    public async Task Codex_signed_in_with_an_API_key_isnt_asked()
    {
        var runner = new AgentRunner(Subscribed, "Login Fix", codexStatus: CodexApiKey);
        Assert.Null(await NewNamer(runner).NameAsync(AgentKinds.Codex, First));
        Assert.Empty(runner.Asked);
    }

    [Theory]
    [InlineData("I can't help with renaming, but here is how to fix the login page")]
    [InlineData("Here are the steps:")]
    [InlineData("I will do that.")]
    [InlineData("Sure!")]
    public async Task An_answer_instead_of_a_name_gives_no_name(string answer)
    {
        var runner = new AgentRunner(Subscribed, answer);
        Assert.Null(await NewNamer(runner).NameAsync(AgentKinds.Claude, First));
    }

    /// <summary>Copilot reads the question as its input, prints only its answer, and can change and run nothing.</summary>
    [Fact]
    public async Task Copilot_is_asked_quietly_reading_only()
    {
        var runner = new AgentRunner(Subscribed, "Login Fix");
        Assert.Equal("Login Fix", await NewNamer(runner).NameAsync(AgentKinds.Copilot, First));
        var asked = Assert.Single(runner.Asked).Arguments;
        Assert.Equal(QuietAgent.CopilotArgs, asked);
        Assert.Contains("--deny-tool=write", asked);
        Assert.Contains("--deny-tool=shell", asked);
    }

    /// <summary>OpenCode names its sessions itself: the page takes its name (js/taskname.js), nothing is asked.</summary>
    [Theory]
    [InlineData(AgentKinds.OpenCode)]
    [InlineData("")]
    public async Task Other_agents_send_the_prompt_nowhere(string agent)
    {
        var runner = new AgentRunner(Subscribed, "Login Fix");
        Assert.Null(await NewNamer(runner).NameAsync(agent, First));
        Assert.Empty(runner.Asked);
    }

    [Fact]
    public async Task An_agent_that_isnt_installed_isnt_asked()
    {
        var runner = new AgentRunner(Subscribed, "Login Fix");
        Assert.Null(await new AgentTaskNamer(new QuietAgent(runner, new Installed(null), new ClaudePlan(runner), new CopilotSignIn(true))).NameAsync(AgentKinds.Codex, First));
        Assert.Empty(runner.Asked);
    }

    [Fact]
    public async Task Only_the_start_of_a_long_prompt_is_sent()
    {
        var runner = new AgentRunner(Subscribed, "Long Task");
        await NewNamer(runner).NameAsync(AgentKinds.Claude, new TaskTopic(null, [new string('a', AgentTaskNamer.MaxPrompt * 2)]));
        Assert.EndsWith("\n1. " + new string('a', AgentTaskNamer.MaxPrompt), Assert.Single(runner.Asked).Input!, StringComparison.Ordinal);
        Assert.DoesNotContain(new string('a', AgentTaskNamer.MaxPrompt + 1), runner.Asked[0].Input!, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_failed_answer_gives_no_name()
    {
        var runner = new AgentRunner(Subscribed, "Error: not signed in", exitCode: 1);
        Assert.Null(await NewNamer(runner).NameAsync(AgentKinds.Claude, First));
    }

    [Theory]
    [InlineData("\n\n  Fix Login  \nmore", "Fix Login")]
    [InlineData("   \n ", null)]
    public void The_answers_first_line_is_the_name(string answer, string? name) => Assert.Equal(name, AgentTaskNamer.FirstLine(answer));

    [Fact]
    public async Task The_page_gets_the_name_for_the_terminal_and_session()
    {
        var sink = new Sink();
        var handler = new TaskNamesHandler(new PageChannel(sink), new FixedNamer("Fix Login"), new Settings(new AppSettings()));
        await handler.NameAsync(new FromPage.TaskNameAsk("t1", "s1", AgentKinds.Claude, null, [Prompt], 3));
        var sent = Assert.Single(sink.Sent);
        Assert.Contains("\"taskname:named\"", sent, StringComparison.Ordinal);
        Assert.Contains("\"Fix Login\"", sent, StringComparison.Ordinal);
        Assert.Contains("\"s1\"", sent, StringComparison.Ordinal);
        Assert.Contains("\"request\":3", sent, StringComparison.Ordinal);
    }

    [Fact]
    public async Task With_the_setting_off_nothing_is_asked()
    {
        var sink = new Sink();
        var namer = new FixedNamer("Fix Login");
        var off = new AppSettings { Agents = new AgentSettings { NameByTask = false } };
        await new TaskNamesHandler(new PageChannel(sink), namer, new Settings(off)).NameAsync(new FromPage.TaskNameAsk("t1", "s1", AgentKinds.Claude, null, [Prompt], 3));
        Assert.Equal(0, namer.Asked);
        Assert.Empty(sink.Sent);
    }

    [Fact]
    public async Task A_missing_or_slow_agent_leaves_the_name_as_it_was()
    {
        var sink = new Sink();
        var handler = new TaskNamesHandler(new PageChannel(sink), new FailingNamer(), new Settings(new AppSettings()));
        await handler.NameAsync(new FromPage.TaskNameAsk("t1", "s1", AgentKinds.Claude, null, [Prompt], 3));
        Assert.Empty(sink.Sent);
    }

    private static AgentTaskNamer NewNamer(AgentRunner runner, bool copilotOnPlan = true) =>
        new(new QuietAgent(runner, new Installed("/fake/agent"), new ClaudePlan(runner), new CopilotSignIn(copilotOnPlan)));

    private sealed class CopilotSignIn(bool onPlan) : ICopilotAccount
    {
        public bool OnGitHubPlan() => onPlan;
    }

    /// <summary>Copilot with a model provider of the user's own (an API key) bills each question: it isn't asked.</summary>
    [Fact]
    public async Task Copilot_with_its_own_provider_is_not_asked()
    {
        var runner = new AgentRunner(Subscribed, "Login Fix");
        Assert.Null(await NewNamer(runner, copilotOnPlan: false).NameAsync(AgentKinds.Copilot, First));
        Assert.Empty(runner.Asked);
    }

    /// <summary>Copilot is on GitHub's plan unless a provider of the user's own is set, in a variable or in its providers file.</summary>
    [Theory]
    [InlineData("", false, true)]
    [InlineData("COPILOT_PROVIDER_BASE_URL", false, false)]
    [InlineData("COPILOT_PROVIDERS_CONFIG", false, false)]
    [InlineData("COPILOT_OFFLINE", false, false)]
    [InlineData("", true, false)]
    public void Copilot_is_on_githubs_plan_without_a_provider_of_the_users(string set, bool providersFile, bool onPlan)
    {
        var home = System.IO.Path.Combine("x", ".copilot");
        Assert.Equal(onPlan, CopilotFiles.OnGitHubPlan(name => name == set ? "true" : name == CopilotFiles.HomeVariable ? home : null,
            path => providersFile && path == System.IO.Path.Combine(home, CopilotFiles.ProvidersFile)));
    }

    /// <summary>
    /// Answers `claude auth status` with <paramref name="authStatus"/>, `codex login status` with <paramref name="codexStatus"/>
    /// (on stderr, as Codex does) and every other run with <paramref name="answer"/>.
    /// </summary>
    private sealed class AgentRunner(string authStatus, string answer, int exitCode = 0, string codexStatus = CodexOnPlan) : IProcessRunner
    {
        public List<ProcessRequest> Asked { get; } = [];

        public ProcessResult Run(ProcessRequest request)
        {
            if (request.Arguments is ["auth", "status"])
            {
                return new ProcessResult(0, Encoding.UTF8.GetBytes(authStatus), "", false);
            }
            if (request.Arguments is ["login", "status"])
            {
                return new ProcessResult(0, [], codexStatus, false);
            }
            Asked.Add(request);
            return new ProcessResult(exitCode, Encoding.UTF8.GetBytes(answer), "", false);
        }

        public Task<ProcessResult> RunAsync(ProcessRequest request, CancellationToken cancel = default) => Task.FromResult(Run(request));
    }

    private sealed class Installed(string? program) : IInstalledAgents
    {
        public string? Find(string agent) => program;
    }

    private sealed class FixedNamer(string name) : ITaskNamer
    {
        public int Asked { get; private set; }

        public Task<string?> NameAsync(string agent, TaskTopic topic)
        {
            Asked++;
            return Task.FromResult<string?>(name);
        }
    }

    private sealed class FailingNamer : ITaskNamer
    {
        public Task<string?> NameAsync(string agent, TaskTopic topic) => throw new ProcessTimeoutException("claude");
    }

    private sealed class Sink : IPageSink
    {
        public ConcurrentQueue<string> Sent { get; } = [];

        public void Send(string json) => Sent.Enqueue(json);
    }

    private sealed class Settings(AppSettings current) : ISettingsStore
    {
        public AppSettings Current { get; } = current;

        public event Action<SettingsSaved>? Saved
        {
            add { }
            remove { }
        }

        public void Save(AppSettings settings)
        {
        }
    }
}
