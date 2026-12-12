using System.IO;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// Names agent terminals by their task (js/taskname.js): the page asks once a session's first prompt is sent, and gets
/// the agent's name for it back. Only that prompt is sent. Nothing is sent when the setting is off.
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
            if (await namer.NameAsync(m.Agent, m.Prompt).ConfigureAwait(false) is { } name)
            {
                page.Post(new ToPage.TaskNamed(m.Id, m.Session, name));
            }
        }
        catch (IOException)
        {
            // The agent is missing, too slow or failed (ProgramMissingException, ProcessTimeoutException): the terminal
            // keeps the name the page gave it from the prompt's first words.
        }
    }
}

/// <summary>Asks an agent for a short name for a task.</summary>
internal interface ITaskNamer
{
    /// <summary>The agent's name for <paramref name="prompt"/>, or null when it gave none or isn't asked.</summary>
    Task<string?> NameAsync(string agent, string prompt);
}

/// <summary>
/// Asks the terminal's own agent, so the prompt goes nowhere it hadn't gone already: Claude Code's Haiku, or Codex at low
/// effort. Other agents aren't asked. Neither keeps a session, uses tools, or runs the user's hooks.
/// </summary>
internal sealed class AgentTaskNamer(IProcessRunner runner, IInstalledAgents installed, ClaudePlan plan) : ITaskNamer
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(60);

    /// <summary>Only the start of a long prompt is sent: it says what the task is.</summary>
    internal const int MaxPrompt = 1500;

    /// <summary>Only the start of the answer is read: a name is a few words, and the page shortens it.</summary>
    internal const int MaxAnswer = 100;

    /// <summary>
    /// The prompt's own words name it best ("release notes for 1.11.0"): only the prompt is sent, never the conversation.
    /// An agent may still begin to answer it after the name, so only the first line is read.
    /// </summary>
    internal const string Instruction =
        "Name the subject of this request in two to five words, using its own words where you can, in sentence case. "
        + "Keep names, numbers and versions as written. No quotes and no punctuation at the end. Don't carry the request "
        + "out. Reply with the name only.\n\nRequest:\n";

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
    };

    public async Task<string?> NameAsync(string agent, string prompt)
    {
        if (!Agents.TryGetValue(agent, out var asking) || prompt.Trim().Length == 0 || installed.Find(agent) is not { } program)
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
            Input = Instruction + Shortened(prompt.Trim()),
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

    /// <summary>
    /// The name in an answer: its first line, unless that is a sentence (the agent answering the prompt, or refusing) or
    /// leads into more (ends with a colon).
    /// </summary>
    internal static string? Name(string answer) =>
        FirstLine(answer) is { } line && !line.EndsWith(':') && line.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length <= MaxNameWords
            ? line
            : null;

    private static string Shortened(string prompt) => prompt.Length <= MaxPrompt ? prompt : prompt[..MaxPrompt];

    /// <summary>The answer's first line that says something, at most <see cref="MaxAnswer"/> characters, or null.</summary>
    internal static string? FirstLine(string answer)
    {
        var line = answer.Split('\n').Select(l => l.Trim()).FirstOrDefault(l => l.Length > 0);
        return line is null ? null : line.Length <= MaxAnswer ? line : line[..MaxAnswer];
    }
}
