using System.IO;
using System.Text.Json;
using Termilly.Desktop.Security;
using Termilly.Desktop.Teams;

namespace Termilly.Desktop.Tests;

/// <summary>A run's plan as its To do task's steps, ticked as tasks land.</summary>
public sealed class TeamTodoTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-teamtodo-" + Guid.NewGuid().ToString("N"));
    private readonly TodoLists _lists;
    private readonly TeamTodo _todo;

    public TeamTodoTests()
    {
        _lists = new TodoLists(Vault.Open(_dir));
        _lists.Load();
        _lists.Keep(JsonElement.Parse("""{"workspaces":[{"id":"w1","tasks":[{"id":"n","text":"Notepad export","details":"Pages as Markdown.\n[ ] #9 old step"}]}],"tabs":[]}"""));
        _todo = new TeamTodo(_lists);
    }

    public void Dispose() => Directory.Delete(_dir, true);

    private string Details => _lists.Find("n")!["details"]!.GetValue<string>();

    [Fact]
    public void The_plan_replaces_older_steps_after_what_the_task_said()
    {
        _todo.SetSteps("n", [new RunTask { Number = 1, Title = "Export one page" }, new RunTask { Number = 2, Title = "Menu item" }]);
        Assert.Equal("Pages as Markdown.\n\n[ ] #1 Export one page\n[ ] #2 Menu item", Details);
    }

    [Fact]
    public void A_landed_task_is_ticked_when_the_steps_are_written_again_and_the_run_moves_the_task_along()
    {
        _todo.SetSteps("n", [new RunTask { Number = 1, Title = "Export one page" }, new RunTask { Number = 2, Title = "Menu item" }]);
        _todo.InProgress("n");
        _todo.SetSteps("n", [new RunTask { Number = 1, Title = "Export one page" }, new RunTask { Number = 2, Title = "Menu item", State = TeamTaskStates.Landed }]);

        Assert.EndsWith("[ ] #1 Export one page\n[x] #2 Menu item", Details);
        Assert.Equal("progress", _lists.Find("n")!["status"]!.GetValue<string>());
        _todo.Done("n");
        Assert.True(_lists.Find("n")!["done"]!.GetValue<bool>());
        Assert.Null(_lists.Find("n")!["status"]);
    }

    [Fact]
    public void A_released_task_is_no_longer_in_progress_and_loses_the_plan_steps_but_keeps_what_it_said()
    {
        _todo.SetSteps("n", [new RunTask { Number = 1, Title = "Export one page" }]);
        _todo.InProgress("n");

        _todo.Release("n");

        Assert.Equal("Pages as Markdown.", Details);
        Assert.Null(_lists.Find("n")!["status"]);
        Assert.Null(_lists.Find("n")!["done"]);
    }
}
