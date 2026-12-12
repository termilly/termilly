using System.IO;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// Names agent terminals by their task (js/taskname.js): the page asks once a session's first prompt is sent, and gets
/// the agent's answer back. Nothing is sent when the setting is off.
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

    internal const string Instruction =
        "Name this coding task in one to three words, in Title Case, without punctuation. Reply with the name only.\n\nTask:\n";

    /// <summary>Haiku, a text answer, no tools, no session kept, and none of the user's settings (so none of their hooks).</summary>
    internal static readonly IReadOnlyList<string> ClaudeArgs =
        ["-p", "--model", "haiku", "--output-format", "text", "--no-session-persistence", "--max-turns", "1", "--tools", "",
         "--setting-sources", ""];

    /// <summary>
    /// The prompt from its input, in any folder, reading only, no session kept, low effort, and no notify program. Without
    /// Termilly's profile (-p termilly) its hooks aren't there, so the question doesn't show as a prompt in a terminal.
    /// </summary>
    internal static readonly IReadOnlyList<string> CodexArgs =
        ["exec", "--skip-git-repo-check", "--sandbox", "read-only", "--ephemeral", "-c", "model_reasoning_effort=low",
         "-c", "notify=[]", "-"];

    /// <summary>How an agent is asked, and whether its sign-in may bill each prompt (ClaudePlan tells).</summary>
    private sealed record Asking(IReadOnlyList<string> Arguments, bool MayPayPerPrompt);

    /// <summary>The agents that are asked; any other isn't.</summary>
    private static readonly Dictionary<string, Asking> Agents = new()
    {
        [AgentKinds.Claude] = new(ClaudeArgs, MayPayPerPrompt: true),
        [AgentKinds.Codex] = new(CodexArgs, MayPayPerPrompt: false),
    };

    public async Task<string?> NameAsync(string agent, string prompt)
    {
        if (!Agents.TryGetValue(agent, out var asking) || prompt.Trim().Length == 0 || installed.Find(agent) is not { } program)
        {
            return null;
        }
        // Signed in with an API key (or Bedrock, Vertex) every prompt is billed: the terminal keeps its first words instead.
        if (asking.MayPayPerPrompt && await plan.PaysPerPromptAsync(program, Path.GetTempPath()).ConfigureAwait(false))
        {
            return null;
        }
        var result = await runner.RunAsync(new ProcessRequest(program, asking.Arguments)
        {
            Input = Instruction + Shortened(prompt.Trim()),
            Timeout = Timeout,
            WorkingDirectory = Path.GetTempPath(),
        }).ConfigureAwait(false);
        return result.Succeeded ? FirstLine(result.Text) : null;
    }

    private static string Shortened(string prompt) => prompt.Length <= MaxPrompt ? prompt : prompt[..MaxPrompt];

    /// <summary>The answer's first line that says something, at most <see cref="MaxAnswer"/> characters, or null.</summary>
    internal static string? FirstLine(string answer)
    {
        var line = answer.Split('\n').Select(l => l.Trim()).FirstOrDefault(l => l.Length > 0);
        return line is null ? null : line.Length <= MaxAnswer ? line : line[..MaxAnswer];
    }
}
