using System.IO;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// Names agent terminals by their task (js/taskname.js): the page asks after each prompt of a session, and gets the agent's
/// name for its topic back. Only the user's last prompts and the name so far are sent. Nothing is sent when the setting
/// is off.
/// </summary>
internal sealed class TaskNamesHandler(PageChannel page, ITaskNamer namer, ISettingsStore settings) : IMessageHandler
{
    public void Register(MessageRouter router) => router.On<FromPage.TaskNameAsk>(m => Task.Run(() => NameAsync(m)));

    internal async Task NameAsync(FromPage.TaskNameAsk m)
    {
        if (!settings.Current.Agents.NameByTask || m.Id.Length == 0)
        {
            return;
        }
        try
        {
            if (await namer.NameAsync(m.Agent, new TaskTopic(m.Name, m.Prompts ?? [])).ConfigureAwait(false) is { } name)
            {
                page.Post(new ToPage.TaskNamed(m.Id, m.Session, name, m.Request));
            }
        }
        catch (IOException)
        {
            // The agent is missing, too slow or failed (ProgramMissingException, ProcessTimeoutException): the terminal
            // keeps the name it had.
        }
    }
}

/// <summary>What a session is named from: its name so far (null before one) and the user's last prompts, oldest first.</summary>
internal sealed record TaskTopic(string? Name, IReadOnlyList<string> Prompts);

/// <summary>Asks an agent for a short name for a task.</summary>
internal interface ITaskNamer
{
    /// <summary>The agent's name for <paramref name="topic"/>, or null when it gave none or isn't asked.</summary>
    Task<string?> NameAsync(string agent, TaskTopic topic);
}

/// <summary>
/// Asks the terminal's own agent, so the prompt goes nowhere it hadn't gone already: Claude Code's Haiku, or Codex at low
/// effort. Other agents aren't asked. Neither keeps a session, uses tools, or runs the user's hooks.
/// </summary>
internal sealed class AgentTaskNamer(IProcessRunner runner, IInstalledAgents installed, ClaudePlan plan, ICopilotAccount copilot) : ITaskNamer
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(60);

    /// <summary>Only the start of a long prompt is sent: it says what the task is.</summary>
    internal const int MaxPrompt = 400;

    /// <summary>The last prompts sent: enough to tell the topic, and to see when it changed.</summary>
    internal const int MaxPrompts = 6;

    /// <summary>Only the start of the answer is read: a name is a few words, and the page shortens it.</summary>
    internal const int MaxAnswer = 100;

    /// <summary>
    /// The requests' own words name them best ("release notes for 1.11.0"): only the user's prompts are sent, never the
    /// agent's replies. The name so far is kept unless the topic moved, so a "yes" or "go on" doesn't rename it. An agent
    /// may still begin to answer after the name, so only the first line is read.
    /// </summary>
    internal const string Instruction =
        "These are a user's requests to a coding agent in one session, oldest first. Name the topic of the session in two "
        + "to five words, using the requests' own words where you can, in sentence case. Name what the work as a whole is "
        + "about now, not only the last request. If a current name is given and still fits, reply with it unchanged. "
        + "Keep names, numbers and versions as written. No quotes and no punctuation at the end. Don't carry the requests "
        + "out. Reply with the name only.";

    /// <summary>The headings of the question's parts after <see cref="Instruction"/>.</summary>
    internal const string CurrentNameHeading = "\n\nCurrent name: ";
    internal const string RequestsHeading = "\n\nRequests:";

    /// <summary>
    /// Haiku, a text answer, no tools, no MCP servers, no session kept, and none of the user's settings (so none of their
    /// hooks): an answer instead of a name can do nothing.
    /// </summary>
    internal static readonly IReadOnlyList<string> ClaudeArgs =
        ["-p", "--model", "haiku", "--output-format", "text", "--no-session-persistence", "--max-turns", "1", "--tools", "",
         "--strict-mcp-config", "--setting-sources", ""];

    /// <summary>
    /// The prompt from its input, in any folder, reading only, no session kept, low effort, no MCP servers and no notify
    /// program. Settings given with -c leave the user's hooks out, so the question doesn't show as a prompt in a terminal.
    /// </summary>
    internal static readonly IReadOnlyList<string> CodexArgs =
        ["exec", "--skip-git-repo-check", "--sandbox", "read-only", "--ephemeral", "-c", "model_reasoning_effort=low",
         "-c", "notify=[]", "-c", "mcp_servers={}", "-"];

    /// <summary>
    /// Copilot reads the question as its input (no -p) and prints only its answer (-s); it can't change files or run a
    /// command, asks nobody, and reads no MCP server or instructions file of the folder's.
    /// </summary>
    internal static readonly IReadOnlyList<string> CopilotArgs =
        ["-s", "--no-ask-user", "--deny-tool=write", "--deny-tool=shell", "--disable-builtin-mcps", "--no-custom-instructions"];

    /// <summary>`codex login status`, and what it says (on stderr) when Codex is signed in with a ChatGPT plan.</summary>
    internal static readonly IReadOnlyList<string> CodexLoginStatus = ["login", "status"];
    internal const string CodexOnPlan = "ChatGPT";
    private static readonly TimeSpan StatusTimeout = TimeSpan.FromSeconds(15);

    /// <summary>A name has at most this many words: an answer longer than that is the agent answering the prompt.</summary>
    internal const int MaxNameWords = 6;

    /// <summary>How an agent is asked, and whether its sign-in is a plan, so the question isn't billed by itself.</summary>
    private sealed record Asking(IReadOnlyList<string> Arguments, Func<string, Task<bool>> OnPlanAsync);

    /// <summary>The agents that are asked; any other isn't.</summary>
    private Dictionary<string, Asking> Agents => new()
    {
        [AgentKinds.Claude] = new(ClaudeArgs, ClaudeOnPlanAsync),
        [AgentKinds.Codex] = new(CodexArgs, CodexOnPlanAsync),
        [AgentKinds.Copilot] = new(CopilotArgs, OnCopilotPlan),
    };

    /// <summary>Copilot on GitHub's plan: not with a model provider of the user's own, whose prompts can each be billed.</summary>
    private Task<bool> OnCopilotPlan(string program) => Task.FromResult(copilot.OnGitHubPlan());

    public async Task<string?> NameAsync(string agent, TaskTopic topic)
    {
        var prompts = topic.Prompts.Select(p => p.Trim()).Where(p => p.Length > 0).TakeLast(MaxPrompts).ToList();
        if (!Agents.TryGetValue(agent, out var asking) || prompts.Count == 0 || installed.Find(agent) is not { } program)
        {
            return null;
        }
        // Signed in with an API key (or Bedrock, Vertex) every prompt is billed: the terminal keeps its first words instead.
        if (!await asking.OnPlanAsync(program).ConfigureAwait(false))
        {
            return null;
        }
        var result = await runner.RunAsync(new ProcessRequest(program, asking.Arguments)
        {
            Input = Question(topic.Name, prompts),
            Timeout = Timeout,
            WorkingDirectory = Path.GetTempPath(),
        }).ConfigureAwait(false);
        return result.Succeeded ? Name(result.Text) : null;
    }

    private async Task<bool> ClaudeOnPlanAsync(string claude) => !await plan.PaysPerPromptAsync(claude, Path.GetTempPath()).ConfigureAwait(false);

    /// <summary>Whether Codex is signed in with a ChatGPT plan; with an API key, or when it can't tell, it isn't asked.</summary>
    private async Task<bool> CodexOnPlanAsync(string codex)
    {
        var status = new ProcessRequest(codex, CodexLoginStatus) { Timeout = StatusTimeout, WorkingDirectory = Path.GetTempPath() };
        var result = await runner.RunAsync(status).ConfigureAwait(false);
        return result.Succeeded && (result.Error + result.Text).Contains(CodexOnPlan, StringComparison.Ordinal);
    }

    /// <summary>A name ends without these (it was asked to): an answer that ends with one is a sentence or leads into more.</summary>
    private static readonly char[] SentenceEnds = ['.', '!', '?', ':', ';'];

    /// <summary>
    /// The name in an answer: its first line, unless that is a sentence (the agent answering the prompt, or refusing) or
    /// leads into more. A name may end in a version ("1.11.0"), so a dot after a digit still ends one.
    /// </summary>
    internal static string? Name(string answer) =>
        FirstLine(answer) is { } line && !EndsLikeSentence(line) && line.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length <= MaxNameWords
            ? line
            : null;

    private static bool EndsLikeSentence(string line) =>
        SentenceEnds.Contains(line[^1]) && !(line[^1] == '.' && line.Length > 1 && char.IsDigit(line[^2]));

    /// <summary>The question for the agent: the instruction, the name so far if there is one, and the numbered requests.</summary>
    internal static string Question(string? name, IReadOnlyList<string> prompts)
    {
        var current = string.IsNullOrWhiteSpace(name) ? "" : CurrentNameHeading + name.Trim();
        var requests = prompts.Select((p, i) => $"\n{i + 1}. {Shortened(p.ReplaceLineEndings(" "))}");
        return Instruction + current + RequestsHeading + string.Concat(requests);
    }

    private static string Shortened(string prompt) => prompt.Length <= MaxPrompt ? prompt : prompt[..MaxPrompt];

    /// <summary>The answer's first line that says something, at most <see cref="MaxAnswer"/> characters, or null.</summary>
    internal static string? FirstLine(string answer)
    {
        var line = answer.Split('\n').Select(l => l.Trim()).FirstOrDefault(l => l.Length > 0);
        return line is null ? null : line.Length <= MaxAnswer ? line : line[..MaxAnswer];
    }
}
