using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using Termilly.Desktop;
using Termilly.Desktop.Security;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>To do lists kept by the host (todo.tmw), so the host can read and change them (agent teams).</summary>
public sealed class TodoListsTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-todo-" + Guid.NewGuid().ToString("N"));
    private readonly Vault _vault;

    public TodoListsTests() => _vault = Vault.Open(_dir);

    public void Dispose()
    {
        if (Directory.Exists(_dir))
        {
            Directory.Delete(_dir, true);
        }
    }

    private static JsonElement PageState(string wsTasks, string tabTasks, int? tabRev = null) =>
        JsonElement.Parse($$"""
        { "version": 1,
          "workspaces": [ { "id": "w1", "name": "termilly", "tasks": {{wsTasks}} } ],
          "tabs": [ { "id": "t1", "wsId": "w1", "tasks": {{tabTasks}}{{(tabRev is { } r ? $", \"tasksRev\": {r}" : "")}} } ] }
        """);

    [Fact]
    public void Before_anything_is_kept_the_saved_workspaces_are_used_as_they_are()
    {
        var lists = new TodoLists(_vault);
        lists.Load();

        var saved = PageState("""[{"id":"a","text":"from workspaces"}]""", "[]");
        var merged = lists.Merge(saved);

        Assert.Equal("from workspaces", merged["workspaces"]![0]!["tasks"]![0]!["text"]!.GetValue<string>());
    }

    [Fact]
    public void Lists_kept_by_the_host_come_back_on_the_workspaces_at_the_next_start()
    {
        var first = new TodoLists(_vault);
        first.Load();
        first.Keep(PageState("""[{"id":"a","text":"ws task"}]""", """[{"id":"b","text":"tab task"}]"""));

        var next = new TodoLists(_vault);
        next.Load();
        var merged = next.Merge(PageState("[]", "[]"));

        Assert.Equal("ws task", merged["workspaces"]![0]!["tasks"]![0]!["text"]!.GetValue<string>());
        Assert.Equal("tab task", merged["tabs"]![0]!["tasks"]![0]!["text"]!.GetValue<string>());
    }

    [Fact]
    public void A_change_made_by_the_host_is_sent_to_the_page_and_saved()
    {
        var lists = new TodoLists(_vault);
        lists.Load();
        lists.Keep(PageState("[]", """[{"id":"b","text":"tab task","details":""}]"""));
        TodoLists.ListChange? seen = null;
        lists.Changed += c => seen = c;

        var changed = lists.Update("b", task => task["details"] = "[ ] Export one page");

        Assert.True(changed);
        Assert.NotNull(seen);
        Assert.Equal("t1", seen!.Owner);
        Assert.Equal(1, seen.Rev);
        Assert.Equal("[ ] Export one page", seen.Tasks[0]!["details"]!.GetValue<string>());
        var next = new TodoLists(_vault);
        next.Load();
        Assert.Equal("[ ] Export one page", next.Find("b")!["details"]!.GetValue<string>());
    }

    [Fact]
    public void A_page_save_from_before_the_host_change_does_not_undo_it()
    {
        var lists = new TodoLists(_vault);
        lists.Load();
        lists.Keep(PageState("""[{"id":"a","text":"ws"}]""", """[{"id":"b","text":"old"}]"""));
        lists.Update("b", task => task["text"] = "new");

        // The page saved before it got the change (no tasksRev yet): its copy of that list is older.
        lists.Keep(PageState("""[{"id":"a","text":"ws edited"}]""", """[{"id":"b","text":"old"}]"""));

        Assert.Equal("new", lists.Find("b")!["text"]!.GetValue<string>());
        Assert.Equal("ws edited", lists.Find("a")!["text"]!.GetValue<string>());

        // Once the page has it (it saves the list with the rev it was sent), its edits count again.
        lists.Keep(PageState("""[{"id":"a","text":"ws edited"}]""", """[{"id":"b","text":"edited on the page"}]""", tabRev: 1));
        Assert.Equal("edited on the page", lists.Find("b")!["text"]!.GetValue<string>());
    }

    [Fact]
    public void A_task_is_added_to_a_list_by_the_host()
    {
        var lists = new TodoLists(_vault);
        lists.Load();
        lists.Keep(PageState("[]", "[]"));

        lists.Add("w1", new JsonObject { ["id"] = "n", ["text"] = "Notepad export" });

        Assert.Equal("w1", lists.OwnerOf("n"));
        Assert.Null(lists.Update("missing", _ => { }) ? "changed" : null);
    }

    [Fact]
    public void A_task_the_host_adds_goes_on_top_as_one_added_on_the_page_does()
    {
        var lists = new TodoLists(_vault);
        lists.Load();
        lists.Keep(PageState("""[{"id":"a","text":"older"}]""", "[]"));
        TodoLists.ListChange? seen = null;
        lists.Changed += c => seen = c;

        lists.Add("w1", new JsonObject { ["id"] = "n", ["text"] = "newest" });

        Assert.Equal(["n", "a"], seen!.Tasks.Select(t => t!["id"]!.GetValue<string>()));
    }
}
