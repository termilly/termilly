using System.Text.Json.Nodes;
using Termilly.Shared;

namespace Termilly.Desktop.Teams;

/// <summary>The To do task a run belongs to: its plan as steps, ticked as tasks land, and its status.</summary>
internal interface ITeamTodo
{
    /// <summary>Writes the plan's tasks as the task's steps ("[ ] #1 Title", "[x]" once landed), after what its details already said.</summary>
    void SetSteps(string task, IReadOnlyList<RunTask> steps);
    /// <summary>The run is closed: the task is done.</summary>
    void Done(string task);
    /// <summary>The run started: the task is in progress.</summary>
    void InProgress(string task);
    /// <summary>A new task in a terminal's or workspace's list, for a run an agent started; its id.</summary>
    string Add(string owner, string title, string details);
    /// <summary>The run went before it finished: the task isn't in progress any more and its plan steps go.</summary>
    void Release(string task);
}

/// <summary>Through the host's To do lists (TodoLists), which send each change to the page.</summary>
internal sealed class TeamTodo(TodoLists lists) : ITeamTodo
{
    private const string Details = "details";
    private const string Status = "status";
    private const string DoneKey = "done";
    private const string Progress = "progress";
    private const string StepPrefix = "[ ] #";
    private const string TickedPrefix = "[x] #";
    private const int TaskIdLength = 13;

    public void SetSteps(string task, IReadOnlyList<RunTask> steps) => lists.Update(task, t =>
    {
        var kept = WithoutSteps(t[Details].AsText() ?? "");
        var lines = steps.Select(s => $"{(s.State == TeamTaskStates.Landed ? TickedPrefix : StepPrefix)}{s.Number} {s.Title}");
        t[Details] = string.Join('\n', kept.Count > 0 ? [.. kept, "", .. lines] : lines);
    });

    public void Done(string task) => lists.Update(task, t =>
    {
        t[DoneKey] = true;
        t.Remove(Status);
    });

    public void InProgress(string task) => lists.Update(task, t => t[Status] = JsonValue.Create(Progress));

    public void Release(string task) => lists.Update(task, t =>
    {
        t[Details] = string.Join('\n', WithoutSteps(t[Details].AsText() ?? ""));
        t.Remove(Status);
    });

    public string Add(string owner, string title, string details)
    {
        var id = $"t{Guid.NewGuid():N}"[..TaskIdLength];
        lists.Add(owner, new JsonObject
        {
            ["id"] = id, ["text"] = title, [Details] = details, ["tags"] = new JsonArray(), [DoneKey] = false,
            ["created"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
        });
        return id;
    }

    /// <summary>What the task's details said, without the plan's steps or the empty lines before them.</summary>
    private static List<string> WithoutSteps(string details)
    {
        var kept = details.Split('\n').Where(l => !IsStep(l)).Select(l => l.TrimEnd('\r')).ToList();
        while (kept.Count > 0 && kept[^1].Length == 0)
        {
            kept.RemoveAt(kept.Count - 1);
        }
        return kept;
    }

    private static bool IsStep(string line) => line.StartsWith(StepPrefix, StringComparison.Ordinal) || line.StartsWith(TickedPrefix, StringComparison.Ordinal);
}
