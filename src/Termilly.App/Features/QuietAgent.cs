using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>Asks one of the user's agents something small, out of sight.</summary>
internal interface IQuietAgent
{
    /// <summary>The agent's answer, or null when it failed or isn't asked (not installed, not on a plan, not an agent that can be).</summary>
    /// <exception cref="IOException">It's missing or too slow (ProgramMissingException, ProcessTimeoutException).</exception>
    Task<string?> AskAsync(string agent, string question);
}

/// <summary>
/// Claude Code's Haiku, Codex at low effort, or Copilot, for a terminal's name (TaskNames.cs) and its prompts' short
/// lines (PromptLines.cs). Other agents aren't asked. None keeps a session, uses tools, or runs the user's hooks.
/// </summary>
internal sealed class QuietAgent(IProcessRunner runner, IInstalledAgents installed, ClaudePlan plan, ICopilotAccount copilot) : IQuietAgent
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(60);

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

    public async Task<string?> AskAsync(string agent, string question)
    {
        if (!Agents.TryGetValue(agent, out var asking) || installed.Find(agent) is not { } program)
        {
            return null;
        }
        // Signed in with an API key (or Bedrock, Vertex) every prompt is billed.
        if (!await asking.OnPlanAsync(program).ConfigureAwait(false))
        {
            return null;
        }
        var result = await runner.RunAsync(new ProcessRequest(program, asking.Arguments)
        {
            Input = question,
            Timeout = Timeout,
            WorkingDirectory = Path.GetTempPath(),
        }).ConfigureAwait(false);
        return result.Succeeded ? result.Text : null;
    }

    private async Task<bool> ClaudeOnPlanAsync(string claude) => !await plan.PaysPerPromptAsync(claude, Path.GetTempPath()).ConfigureAwait(false);

    /// <summary>Whether Codex is signed in with a ChatGPT plan; with an API key, or when it can't tell, it isn't asked.</summary>
    private async Task<bool> CodexOnPlanAsync(string codex)
    {
        var status = new ProcessRequest(codex, CodexLoginStatus) { Timeout = StatusTimeout, WorkingDirectory = Path.GetTempPath() };
        var result = await runner.RunAsync(status).ConfigureAwait(false);
        return result.Succeeded && (result.Error + result.Text).Contains(CodexOnPlan, StringComparison.Ordinal);
    }
}
