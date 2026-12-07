using System.IO;
using System.Text;
using System.Text.Json;
using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Security;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Tests;

/// <summary>The files attached to To do tasks (TaskFiles.cs): copied under safe names, read back, and cleared at a later start.</summary>
public sealed class TaskFilesTests : IDisposable
{
    private const string TaskId = "k1-abc";
    private readonly string _dir = Directory.CreateTempSubdirectory("termilly-taskfiles-").FullName;
    private readonly Clock _clock = new();
    private readonly TaskFileStore _store;

    public TaskFilesTests() => _store = new TaskFileStore(Path.Combine(_dir, "kept"), _clock);

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2026, 12, 7, 12, 0, 0, TimeSpan.Zero);

        public override DateTimeOffset GetUtcNow() => Now;
    }

    private static Dictionary<string, IReadOnlySet<string>> Kept(string task, params string[] names) => new() { [task] = names.ToHashSet() };

    private string Original(string name, string text = "hello")
    {
        var path = Path.Combine(_dir, name);
        File.WriteAllText(path, text);
        return path;
    }

    private string KeptPath(string name) => Path.Combine(_store.Folder, TaskId, name);

    [Fact]
    public void A_file_is_copied_so_it_stays_when_the_original_goes()
    {
        var original = Original("layout.log");
        var kept = _store.Keep(TaskId, original);
        File.Delete(original);

        Assert.Equal(new KeptTaskFile("layout.log", 5), kept);
        Assert.Equal("hello", File.ReadAllText(_store.PathOf(TaskId, "layout.log")!));
    }

    [Fact]
    public void A_name_already_there_gets_a_number()
    {
        var names = Enumerable.Range(0, 3).Select(_ => _store.Write(TaskId, "shot.png", [1]).Name);
        Assert.Equal(["shot.png", "shot-2.png", "shot-3.png"], names);
    }

    [Theory]
    [InlineData("..\\..\\evil.txt", "-..-evil.txt")]
    [InlineData("a[1] 'x'.png", "a-1- -x-.png")]
    [InlineData(".gone", "gone")]
    [InlineData("   ", "file")]
    [InlineData("a%PATH%$x`.txt", "a-PATH--x-.txt")]
    public void A_name_can_reach_nothing_outside_and_breaks_no_prompt(string name, string clean) =>
        Assert.Equal(clean, TaskFileStore.CleanName(name));

    [Fact]
    public void A_long_name_keeps_its_extension()
    {
        var clean = TaskFileStore.CleanName(new string('a', 300) + ".png");
        Assert.Equal(80, clean.Length);
        Assert.EndsWith(".png", clean, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("..", "a.txt")]
    [InlineData("k1/../k2", "a.txt")]
    [InlineData(TaskId, "../a.txt")]
    [InlineData(TaskId, ".gone")]
    public void Nothing_outside_a_tasks_folder_is_found(string task, string name)
    {
        Directory.CreateDirectory(Path.Combine(_store.Folder, TaskId));
        File.WriteAllText(Path.Combine(_store.Folder, "a.txt"), "x");
        File.WriteAllText(KeptPath(".gone"), "");
        Assert.Null(_store.PathOf(task, name));
    }

    [Fact]
    public void A_long_name_already_there_is_still_found_under_its_number()
    {
        var name = new string('a', 200) + ".txt";
        _store.Write(TaskId, name, [1]);
        var second = _store.Write(TaskId, name, [2]);
        Assert.EndsWith("-2.txt", second.Name);
        Assert.NotNull(_store.PathOf(TaskId, second.Name));
    }

    [Fact]
    public void A_folder_is_refused() => Assert.Throws<InvalidDataException>(() => _store.Keep(TaskId, _dir));

    [Fact]
    public void Only_a_picture_is_shown()
    {
        _store.Write(TaskId, "a.png", [1, 2]);
        _store.Write(TaskId, "a.svg", [1, 2]);
        Assert.Equal("image/png", _store.Picture(TaskId, "a.png")!.Value.Type);
        Assert.Null(_store.Picture(TaskId, "a.svg"));
    }

    [Fact]
    public void A_file_taken_off_its_task_goes_at_the_next_start_and_the_others_stay()
    {
        _store.Write(TaskId, "a.txt", [1]);
        _store.Write(TaskId, "b.txt", [1]);
        _store.Sweep(Kept(TaskId, "b.txt"));
        Assert.False(File.Exists(KeptPath("a.txt")));
        Assert.True(File.Exists(KeptPath("b.txt")));
    }

    [Fact]
    public void A_task_in_no_list_keeps_its_files_for_a_while_and_for_good_when_it_comes_back()
    {
        _store.Write(TaskId, "a.txt", [1]);
        _store.Sweep(Kept("other"));
        _clock.Now += TaskFileStore.GoneLife - TimeSpan.FromDays(1);
        _store.Sweep(Kept("other"));
        Assert.True(File.Exists(KeptPath("a.txt")));

        _store.Sweep(Kept(TaskId, "a.txt")); // its terminal was opened again
        _clock.Now += TimeSpan.FromDays(2);
        _store.Sweep(Kept("other"));
        Assert.True(File.Exists(KeptPath("a.txt")));

        _clock.Now += TaskFileStore.GoneLife + TimeSpan.FromDays(1);
        _store.Sweep(Kept("other"));
        Assert.False(Directory.Exists(Path.Combine(_store.Folder, TaskId)));
    }

    [Fact]
    public void The_lists_say_which_files_each_task_has_once_they_are_read()
    {
        var lists = new TodoLists(Vault.Open(Path.Combine(_dir, "data")));
        Assert.Null(lists.FilesByTask()); // not read yet: clearing now would take every file
        lists.Load();
        Assert.Null(lists.FilesByTask());
        lists.Keep(JsonElement.Parse("""{ "workspaces": [ { "id": "w", "tasks": [ { "id": "a", "files": [ { "name": "x.png" } ] }, { "id": "b" } ] } ] }"""));
        var files = lists.FilesByTask()!;
        Assert.Equal(["x.png"], files["a"]);
        Assert.Empty(files["b"]);
    }

    [Fact]
    public void One_file_that_cannot_be_attached_does_not_keep_the_others_out()
    {
        var sink = new RecordingSink();
        var handler = new TaskFilesHandler(new PageChannel(sink), _store, new TodoLists(Vault.Open(Path.Combine(_dir, "data"))), null!, null!);
        handler.Add("r1", TaskId, [Original("a.txt"), Path.Combine(_dir, "missing.txt"), Original("b.txt")]);
        var answer = JsonDocument.Parse(sink.Sent.Single()).RootElement;
        Assert.Equal(["a.txt", "b.txt"], answer.GetProperty("files").EnumerateArray().Select(f => f.GetProperty("name").GetString()!));
        Assert.Contains("missing.txt", answer.GetProperty("error").GetString(), StringComparison.Ordinal);
    }

    [Fact]
    public void Pasted_content_is_kept_as_text_or_as_bytes()
    {
        var handler = new TaskFilesHandler(new PageChannel(new RecordingSink()), _store, new TodoLists(Vault.Open(Path.Combine(_dir, "data"))), null!, null!);
        handler.Write(new FromPage.TaskFilesWrite("r", TaskId, "output.txt", Text: "línea"));
        handler.Write(new FromPage.TaskFilesWrite("r", TaskId, "a.png", Data: Convert.ToBase64String([9, 8])));
        Assert.Equal("línea", File.ReadAllText(KeptPath("output.txt"), Encoding.UTF8));
        Assert.Equal([9, 8], File.ReadAllBytes(KeptPath("a.png")));
    }

    private sealed class RecordingSink : Platform.IPageSink
    {
        public List<string> Sent { get; } = [];

        public void Send(string json) => Sent.Add(json);
    }
}

/// <summary>The GitHub issues and pull requests named in a task (Features/TodoLinks.cs).</summary>
public sealed class TodoLinksTests
{
    [Theory]
    [InlineData("https://github.com/termilly/termilly/issues/128", "repos/termilly/termilly/issues/128")]
    [InlineData("https://github.com/a/b.c/pull/7/files#diff", "repos/a/b.c/issues/7")]
    [InlineData("https://github.com/a/b/issues/7?x=1", "repos/a/b/issues/7")]
    [InlineData("https://github.com/a/../issues/7", null)]
    [InlineData("https://github.com/a/b/issues", null)]
    [InlineData("https://evil.com/a/b/issues/7", null)]
    [InlineData("https://github.com/a/b/issues/7x", null)]
    public void An_address_is_asked_about_only_when_it_is_an_issue_or_pull_request(string url, string? endpoint) =>
        Assert.Equal(endpoint, TodoLinks.EndpointOf(url));

    [Theory]
    [InlineData("""{"title":"T","state":"open","comments":3}""", GitHubLinkStates.Open, 3)]
    [InlineData("""{"title":"T","state":"closed"}""", GitHubLinkStates.Closed, 0)]
    [InlineData("""{"title":"T","state":"open","draft":true,"pull_request":{"merged_at":null}}""", GitHubLinkStates.Draft, 0)]
    [InlineData("""{"title":"T","state":"closed","pull_request":{"merged_at":"2026-12-01T00:00:00Z"}}""", GitHubLinkStates.Merged, 0)]
    public void Its_state_is_read(string json, string state, int comments)
    {
        var info = TodoLinks.Read("r", json);
        Assert.Equal(("T", state, comments), (info.Title, info.State, info.Comments));
    }

    [Theory]
    [InlineData("not json")]
    [InlineData("""{"message":"Not Found"}""")]
    public void What_is_not_an_issue_has_no_title(string answer) => Assert.Null(TodoLinks.Read("r", answer).Title);
}
