extern alias agent;

using System.IO;
using System.Text.Json.Nodes;
using agent::Termilly.Agent;
using Termilly.Shared;

namespace Termilly.Desktop.Tests;

/// <summary>An agent's guides reach it besides the user's prompt: in the answer to its hooks, or in OpenCode's file.</summary>
public sealed class AgentGuidesTests : IDisposable
{
    private const string Pane = "t1";
    private const string Text = "Commit your work.\n\nYou work in \"D:\\r\".";

    private readonly string _folder = Directory.CreateTempSubdirectory("termilly-guides-").FullName;
    private readonly List<JsonObject> _asked = [];
    private Func<JsonNode?> _page = () => new JsonObject { ["text"] = Text };

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    private AgentGuides Guides() => new((_, args, _) =>
    {
        _asked.Add(args);
        return Task.FromResult(_page());
    }, _folder);

    private static AgentEvent Event(string name, string? source = null) => new(Pane, name, "s1", null, null, null, Source: source);

    [Theory]
    [InlineData(SessionSources.Startup)]
    [InlineData(SessionSources.Clear)]
    [InlineData(SessionSources.Compact)]
    [InlineData(null)]
    public async Task A_session_gets_them_as_it_starts(string? source)
    {
        var guides = Guides();
        Assert.Equal(Text, await guides.ForAsync(Event(HookEvents.SessionStart, source)));
        Assert.Equal(Pane, (string?)_asked[0]["pane"]);
        Assert.Equal("s1", (string?)_asked[0]["session"]);
        guides.Given(Event(HookEvents.SessionStart));
        Assert.Null(await guides.ForAsync(Event(HookEvents.UserPromptSubmit)));
        Assert.Single(_asked);
    }

    [Fact]
    public async Task A_session_brought_back_has_them_already()
    {
        var guides = Guides();
        Assert.Null(await guides.ForAsync(Event(HookEvents.SessionStart, SessionSources.Resume)));
        Assert.Null(await guides.ForAsync(Event(HookEvents.UserPromptSubmit)));
        Assert.Empty(_asked);
    }

    [Fact]
    public async Task A_page_still_loading_gives_them_with_the_next_prompt()
    {
        var guides = Guides();
        _page = () => throw new InvalidOperationException("Termilly's window didn't answer.");
        Assert.Null(await guides.ForAsync(Event(HookEvents.SessionStart, SessionSources.Startup)));
        _page = () => new JsonObject { ["text"] = Text };
        Assert.Equal(Text, await guides.ForAsync(Event(HookEvents.UserPromptSubmit)));
    }

    [Fact]
    public async Task A_terminal_with_none_is_not_asked_about_at_each_prompt()
    {
        var guides = Guides();
        _page = () => new JsonObject { ["text"] = "" };
        Assert.Null(await guides.ForAsync(Event(HookEvents.SessionStart)));
        Assert.Null(await guides.ForAsync(Event(HookEvents.UserPromptSubmit)));
        Assert.Single(_asked);
    }

    [Fact]
    public async Task A_closed_terminal_leaves_no_file()
    {
        var file = AgentFiles.GuidesFile(_folder, Pane)!;
        await File.WriteAllTextAsync(file, Text);
        Guides().Forget(Pane);
        Assert.False(File.Exists(file));
    }

    /// <summary>Ids are read back from a saved window: one that names another folder deletes nothing.</summary>
    [Fact]
    public async Task An_id_that_is_a_path_deletes_nothing()
    {
        var mine = Path.Combine(_folder, "mine.md");
        await File.WriteAllTextAsync(mine, Text);
        var guides = new AgentGuides((_, _, _) => Task.FromResult<JsonNode?>(null), Path.Combine(_folder, "guides"));
        guides.Forget("../mine");
        guides.Forget(Path.Combine(_folder, "mine"));
        Assert.True(File.Exists(mine));
    }

    [Fact]
    public async Task Another_session_brought_back_leaves_them_owed()
    {
        var guides = Guides();
        _page = () => throw new InvalidOperationException("There's no such terminal yet.");
        await guides.ForAsync(Event(HookEvents.SessionStart));
        await guides.ForAsync(Event(HookEvents.SessionStart, SessionSources.Resume) with { Session = "s2" });
        _page = () => new JsonObject { ["text"] = Text };
        Assert.Equal(Text, await guides.ForAsync(Event(HookEvents.UserPromptSubmit)));
    }

    /// <summary>Over the real pipe, as the hook asks; another window's terminal gets none.</summary>
    [Theory]
    [InlineData(true, Text)]
    [InlineData(false, null)]
    public async Task The_hooks_answer_carries_them(bool known, string? expected)
    {
        using var hooks = new AgentHooks(_ => known ? HookReply.Ok : HookReply.Unknown, $"termilly-test-{Guid.NewGuid():N}", guides: Guides());
        var message = Protocol.Message(Pane, HookEvents.SessionStart, """{"session_id":"s1","source":"startup"}""");
        var reply = await Task.Run(() => Protocol.Send(hooks.PipeName, message, TimeSpan.FromSeconds(5)));
        Assert.Equal(expected, HookReplies.ContextOf(reply));
    }

    /// <summary>Each agent's own form, as tried on Claude Code 2.1.347, Codex 0.177.4 and Copilot 1.0.126.</summary>
    [Theory]
    [InlineData(AgentKinds.Claude, true)]
    [InlineData(AgentKinds.Codex, true)]
    [InlineData(AgentKinds.Copilot, false)]
    public void The_hook_prints_them_as_its_agent_reads_them(string agent, bool wrapped)
    {
        var printed = JsonNode.Parse(HookDecision.For(agent, HookEvents.SessionStart, HookReplies.WithContext(Text))!)!;
        var said = wrapped ? printed["hookSpecificOutput"]! : printed;
        Assert.Equal(Text, (string?)said["additionalContext"]);
        Assert.Equal(wrapped ? HookEvents.SessionStart : null, (string?)said["hookEventName"]);
    }

    [Fact]
    public void Only_a_start_or_a_prompt_prints_them() =>
        Assert.Null(HookDecision.For(AgentKinds.Claude, HookEvents.Stop, HookReplies.WithContext(Text)));
}
