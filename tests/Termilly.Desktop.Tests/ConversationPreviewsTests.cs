using System.Globalization;
using System.IO;
using Termilly.Desktop.Conversations;
using Termilly.Shared;

namespace Termilly.Desktop.Tests;

/// <summary>The popup beside a closed agent's row: its first prompt, its answer, and its commits with what git counted.</summary>
public sealed class ConversationPreviewsTests : IDisposable
{
    private const string Session = "11111111-2222-3333-4444-555555555555";
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-preview-" + Guid.NewGuid().ToString("N"));
    private string Repo => Path.Combine(_dir, "repo");

    public ConversationPreviewsTests() => Directory.CreateDirectory(Repo);

    public void Dispose()
    {
        foreach (var file in Directory.EnumerateFiles(_dir, "*", SearchOption.AllDirectories))
        {
            File.SetAttributes(file, FileAttributes.Normal);
        }
        Directory.Delete(_dir, recursive: true);
    }

    private static string Stamp(string time) => $"2026-12-01T{time}Z";

    private static long Ms(string time) => DateTimeOffset.Parse(Stamp(time), CultureInfo.InvariantCulture).ToUnixTimeMilliseconds();

    private static string You(string text, string time) => $$$"""{"type":"user","message":{"content":"{{{text}}}"},"timestamp":"{{{Stamp(time)}}}"}""";

    private static string Says(string text, string time) =>
        $$$"""{"type":"assistant","message":{"content":[{"type":"text","text":"{{{text}}}"}]},"timestamp":"{{{Stamp(time)}}}"}""";

    private static string[] Commits(string id, string subject, string time) =>
    [
        $$$"""{"type":"assistant","message":{"content":[{"type":"tool_use","id":"{{{id}}}","name":"Bash","input":{"command":"git commit -m '{{{subject}}}'"}}]},"timestamp":"{{{Stamp(time)}}}"}""",
        $$$"""{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"{{{id}}}","content":""}]},"timestamp":"{{{Stamp(time)}}}"}""",
    ];

    private ConversationPreview? Read(string[] lines, long? since = null, string? repo = null)
    {
        var folder = Directory.CreateDirectory(Path.Combine(_dir, "projects", "p"));
        File.WriteAllLines(Path.Combine(folder.FullName, Session + ".jsonl"), lines);
        var previews = new ConversationPreviews(() => [new ClaudeConversations(Path.Combine(_dir, "projects"))], new CommitLines(TestServices.Git));
        return previews.Read(new StepsRequest(AgentKinds.Claude, Session, null, null, since, null), repo);
    }

    private string Commit(string subject, string time, params (string Name, string Text)[] files)
    {
        foreach (var (name, text) in files)
        {
            File.WriteAllText(Path.Combine(Repo, name), text);
        }
        var stamp = Stamp(time);
        TestServices.Git.Text(Repo, "add", "-A");
        TestServices.Git.Text(Repo, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.autocrlf=false", "commit", "-q", "-m", subject, "--date", stamp);
        return TestServices.Git.Text(Repo, "rev-parse", "HEAD");
    }

    [Fact]
    public void The_answer_is_from_the_turn_of_the_last_commit()
    {
        var found = Read([You("add a menu", "10:00:00"), Says("Looking.", "10:01:00"), .. Commits("a", "Menu", "10:02:00"), Says("The menu is there.", "10:03:00"),
            You("[Request interrupted by user]", "10:04:00"), You("any files left?", "10:05:00"), Says("None.", "10:06:00")])!;

        Assert.Equal((2, "add a menu", Ms("10:00:00"), "The menu is there."), (found.Prompts, found.Prompt, found.PromptAt!.Value, found.Answer));
        Assert.Equal(["Menu"], found.Commits.Select(c => c.Text));
    }

    [Fact]
    public void Without_a_commit_the_answer_is_its_last_words() =>
        Assert.Equal("Second.", Read([You("one", "10:00:00"), Says("First.", "10:01:00"), You("two", "10:02:00"), Says("Second.", "10:03:00")])!.Answer);

    [Fact]
    public void A_copied_chat_has_none_of_its_starters()
    {
        string[] lines = [You("theirs", "10:00:00"), Says("Theirs.", "10:01:00"), You("own", "11:00:00"), Says("Own.", "11:01:00")];

        Assert.Equal((1, "own", "Own."), Read(lines, Ms("10:30:00")) is { } own ? (own.Prompts, own.Prompt, own.Answer) : default);
        Assert.Equal((0, null, null), Read(lines, Ms("12:00:00")) is { } none ? (none.Prompts, none.Prompt, none.Answer) : default);
    }

    [Fact]
    public void Commits_have_the_lines_git_counted_and_two_with_one_name_are_told_apart()
    {
        TestServices.Git.Text(Repo, "init", "-q", "-b", "main");
        Commit("Fix", "09:00:00", ("a.txt", "0\n"));
        var first = Commit("Fix", "10:02:30", ("a.txt", "1\n2\n"), ("b.txt", "1\n"));
        var second = Commit("Fix", "10:04:30", ("a.txt", "1\n"));

        var found = Read([You("go", "10:00:00"), .. Commits("a", "Fix", "10:02:00"), .. Commits("b", "Fix", "10:04:00"), .. Commits("c", "Gone", "10:05:00")], repo: Repo)!;

        Assert.Equal([first, second, null], found.Commits.Select(c => c.Hash));
        Assert.Equal([("a.txt", 2, 1), ("b.txt", 1, 0)], found.Commits[0].Files!.Select(f => (f.Path, f.Added, f.Removed)));
        Assert.Equal([("a.txt", 0, 1)], found.Commits[1].Files!.Select(f => (f.Path, f.Added, f.Removed)));
        Assert.Null(found.Commits[2].Files);
    }

    [Fact]
    public void Commits_are_listed_without_lines_where_there_is_no_repository()
    {
        string[] lines = [You("go", "10:00:00"), .. Commits("a", "Fix", "10:02:00")];

        foreach (var repo in new[] { null, Path.Combine(_dir, "gone"), Repo })
        {
            Assert.Equal([new CommitMade("Fix", Ms("10:02:00"))], Read(lines, repo: repo)!.Commits);
        }
    }

    [Fact]
    public void A_conversation_that_is_not_here_gives_nothing() => Assert.Null(
        new ConversationPreviews(() => [], new CommitLines(TestServices.Git)).Read(new StepsRequest(AgentKinds.Claude, Session, null, null, null, null), null));
}
