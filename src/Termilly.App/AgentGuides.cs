using System.Collections.Concurrent;
using System.IO;
using System.Text.Json.Nodes;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>
/// Gives a starting agent its guides (Settings › Agents › Guides) besides the user's prompt, so the prompt stays as it was
/// typed: in the answer to its SessionStart hook, or OpenCode's shim (Termilly.Agent/Agents/GuidesFile.cs).
/// </summary>
internal interface IAgentGuides
{
    /// <summary>The text an event is answered with; null for none.</summary>
    Task<string?> ForAsync(AgentEvent e);

    /// <summary>The answer with an event's text went out (null: one without a text, so nothing was given).</summary>
    void Given(AgentEvent? e);

    /// <summary>The terminal closed or starts anew.</summary>
    void Forget(string pane);
}

/// <summary>
/// The page knows the terminals and the guides (js/guidesatstart.js), so it's asked. One that can't answer in time (it's
/// still loading) leaves the guides owed, and the session's next prompt gets them.
/// </summary>
/// <param name="askPage">Asks the page one of its methods, for at most so long; throws InvalidOperationException without an answer.</param>
/// <param name="folder">Where the guides of agents without hooks are kept, a file for each terminal.</param>
internal sealed class AgentGuides(Func<string, JsonObject, TimeSpan, Task<JsonNode?>> askPage, string folder) : IAgentGuides
{
    /// <summary>The call's fields, and its answer's (js/guidesatstart.js).</summary>
    private static class Keys
    {
        public const string Pane = "pane";
        public const string Session = "session";
        public const string Text = "text";
    }

    /// <summary>Terminals whose agent's session started and hasn't got its guides.</summary>
    private readonly ConcurrentDictionary<string, bool> _owed = new();

    public async Task<string?> ForAsync(AgentEvent e)
    {
        if (!Wants(e))
        {
            return null;
        }
        try
        {
            var call = new JsonObject { [Keys.Pane] = e.Pane, [Keys.Session] = e.Session };
            var answer = await askPage(ApiMethods.Guides, call, e.Event == HookEvents.Guides ? PipeTimeouts.PageStartGuides : PipeTimeouts.HookGuides).ConfigureAwait(false);
            if (answer?[Keys.Text]?.ToString() is { Length: > 0 } text)
            {
                return text;
            }
            _owed.TryRemove(e.Pane, out _); // none for this one
        }
        catch (InvalidOperationException)
        {
            // The page is loading, or busy: still owed.
        }
        return null;
    }

    /// <summary>Whether an event is one that brings guides: a session's start, a prompt it got none before, OpenCode's shim.</summary>
    private bool Wants(AgentEvent e)
    {
        if (e.Subagent is not null)
        {
            return false;
        }
        switch (e.Event)
        {
            case HookEvents.Guides:
                return true;
            case HookEvents.SessionStart when SessionSources.NeedsGuides(e.Source):
                _owed[e.Pane] = true;
                return true;
            case HookEvents.SessionStart:
                _owed.TryRemove(e.Pane, out _);
                return false;
            default:
                return e.Event == HookEvents.UserPromptSubmit && _owed.ContainsKey(e.Pane);
        }
    }

    public void Given(AgentEvent? e)
    {
        if (e is not null)
        {
            _owed.TryRemove(e.Pane, out _);
        }
    }

    public void Forget(string pane)
    {
        _owed.TryRemove(pane, out _);
        Storage.Try(() => File.Delete(Path.Combine(folder, pane + AgentFiles.GuidesExtension)));
    }
}
