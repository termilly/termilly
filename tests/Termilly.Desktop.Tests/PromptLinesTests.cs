using System.Collections.Concurrent;
using System.IO;
using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Platform;
using Termilly.Desktop.Security;
using Termilly.Desktop.Services;
using Termilly.Shared;

namespace Termilly.Desktop.Tests;

/// <summary>Prompts get short lines from the agent they went to, once each, and only when the setting is on.</summary>
public sealed class PromptLinesTests : IDisposable
{
    private const int Days = 30;
    private const string Long = "remove the tooltips from the main app toolbar, all of them";
    private const string Other = "mockup five different merge cards for the end of a worktree";
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-tests", Guid.NewGuid().ToString("N"));
    private readonly Vault _vault;
    private readonly PromptLineStore _kept;
    private readonly Sink _sink = new();

    public PromptLinesTests()
    {
        _vault = Vault.Open(_dir);
        _kept = new PromptLineStore(_vault);
    }

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private PromptLinesHandler Handler(Quiet quiet, bool on = true) =>
        new(new PageChannel(_sink), new AgentPromptShortener(quiet), _kept, new Settings(new AppSettings { Agents = new AgentSettings { NameByTask = on } }));

    [Fact]
    public async Task Several_prompts_are_asked_for_at_once_and_answered_by_number()
    {
        var quiet = new Quiet("Here you go:\n2. Five merge cards\r\n1. Remove toolbar tooltips\n7. Not asked");
        await Handler(quiet).AnswerAsync(new(3, AgentKinds.Claude, [Long, Other]));
        Assert.Equal(AgentPromptShortener.Instruction + "\n1. " + Long + "\n2. " + Other, Assert.Single(quiet.Asked));
        Assert.Contains("""
            "request":3,"lines":["Remove toolbar tooltips","Five merge cards"],"done":true
            """, Assert.Single(_sink.Sent), StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_prompt_is_asked_for_once_and_kept_over_a_restart()
    {
        await Handler(new Quiet("1. Remove toolbar tooltips")).AnswerAsync(new(1, AgentKinds.Claude, [Long]));
        Assert.Equal(["Remove toolbar tooltips"], new PromptLineStore(_vault).Of([Long], Days));

        var quiet = new Quiet("1. Five merge cards");
        await Handler(quiet).AnswerAsync(new(2, AgentKinds.Claude, [Long, Other]));
        Assert.EndsWith("Requests:\n1. " + Other, Assert.Single(quiet.Asked), StringComparison.Ordinal);
        var sent = _sink.Sent.Skip(1).ToArray();
        Assert.Contains("""
            ["Remove toolbar tooltips",null],"done":false
            """, sent[0], StringComparison.Ordinal);
        Assert.Contains("""
            ["Remove toolbar tooltips","Five merge cards"],"done":true
            """, sent[1], StringComparison.Ordinal);
    }

    [Fact]
    public async Task With_the_setting_off_nothing_is_asked()
    {
        var quiet = new Quiet("1. x");
        await Handler(quiet, on: false).AnswerAsync(new(1, AgentKinds.Claude, [Long]));
        Assert.Empty(quiet.Asked);
        Assert.Contains("\"done\":true", Assert.Single(_sink.Sent), StringComparison.Ordinal);
    }

    [Fact]
    public async Task An_agent_that_fails_or_is_missing_still_ends_the_question()
    {
        await Handler(new Quiet(null)).AnswerAsync(new(1, AgentKinds.Claude, [Long]));
        await Handler(new Quiet(null, fails: true)).AnswerAsync(new(2, AgentKinds.Claude, [Long]));
        Assert.All(_sink.Sent, sent => Assert.Contains("[null],\"done\":true", sent, StringComparison.Ordinal));
        Assert.Equal(2, _sink.Sent.Count);
        Assert.Equal([null], _kept.Of([Long], Days));
    }

    [Fact]
    public void An_answer_to_the_prompt_is_no_short_line() =>
        Assert.Equal<IEnumerable<string?>>([null, "Fix login"], AgentPromptShortener.Lines("1. I can't remove those tooltips without seeing the project first\n2. Fix login", 2));

    [Fact]
    public void The_kept_lines_go_with_history()
    {
        _kept.Add([("new", "New")], Days, _kept.Clears);
        _kept.Add([("old", "Old")], Days * 2, _kept.Clears, DateTimeOffset.UtcNow.AddDays(-Days - 1));
        Assert.Equal(["Old", "New"], _kept.Of(["old", "new"], Days * 2));
        Assert.Equal([null, "New"], _kept.Of(["old", "new"], Days));
        _kept.Clear();
        Assert.Equal([null], new PromptLineStore(_vault).Of(["new"], Days));
    }

    [Fact]
    public async Task History_cleared_while_the_agent_answers_keeps_nothing()
    {
        await Handler(new Quiet("1. Remove toolbar tooltips", meanwhile: _kept.Clear)).AnswerAsync(new(1, AgentKinds.Claude, [Long]));
        Assert.Equal([null], _kept.Of([Long], Days));
    }

    /// <summary>Settings' Clear takes closed terminals by a plan: what their prompts were said in short goes too, but not on a dry run.</summary>
    [Fact]
    public void Clearing_closed_terminals_takes_the_lines_too()
    {
        _kept.Add([("p", "P")], Days, _kept.Clears);
        Assert.False(HistoryManageHandler.TakesPromptLines(new HistoryPlan { Kinds = [HistoryManager.Kinds.Closed] }, dryRun: true));
        Assert.False(HistoryManageHandler.TakesPromptLines(new HistoryPlan { Kinds = [HistoryManager.Kinds.Commands] }, dryRun: false));
        Assert.True(HistoryManageHandler.TakesPromptLines(new HistoryPlan { Kinds = [HistoryManager.Kinds.Closed] }, dryRun: false));
        Assert.True(HistoryManageHandler.TakesPromptLines(new HistoryPlan { Ids = ["h1"] }, dryRun: false));
    }

    private sealed class Quiet(string? answer, bool fails = false, Action? meanwhile = null) : IQuietAgent
    {
        public List<string> Asked { get; } = [];

        public Task<string?> AskAsync(string agent, string question)
        {
            Asked.Add(question);
            meanwhile?.Invoke();
            return fails ? throw new ProcessTimeoutException(agent) : Task.FromResult(answer);
        }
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
