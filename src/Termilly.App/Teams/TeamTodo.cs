using System.Text.Json.Nodes;
using Termilly.Shared;

namespace Termilly.Desktop.Teams;

/// <summary>The To do task a run belongs to: its plan as steps, ticked as tasks land, and its status.</summary>
internal interface ITeamTodo
{
    /// <summary>Writes the plan's tasks as the task's steps ("[ ] #1 Title"), after what its details already said.</summary>
    void SetSteps(string task, IReadOnlyList<RunTask> steps);
    /// <summary>Ticks the step for a landed task.</summary>
    void Tick(string task, int number);
    /// <summary>The run is closed: the task is done.</summary>
    void Done(string task);
    /// <summary>The run started: the task is in progress.</summary>
    void InProgress(string task);
    /// <summary>A new task in a terminal's or workspace's list, for a run an agent started; its id.</summary>
    string Add(string owner, string title, string details);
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
        var kept = (t[Details].AsText() ?? "").Split('\n').Where(l => !IsStep(l)).Select(l => l.TrimEnd('\r')).ToList();
        while (kept.Count > 0 && kept[^1].Length == 0)
        {
            kept.RemoveAt(kept.Count - 1);
        }
        var lines = steps.Select(s => $"{(s.State == TeamTaskStates.Landed ? TickedPrefix : StepPrefix)}{s.Number} {s.Title}");
        t[Details] = string.Join('\n', kept.Count > 0 ? [.. kept, "", .. lines] : lines);
    });

    public void Tick(string task, int number) => lists.Update(task, t =>
    {
        var open = $"{StepPrefix}{number} ";
        t[Details] = string.Join('\n', (t[Details].AsText() ?? "").Split('\n').Select(l => l.StartsWith(open, StringComparison.Ordinal) ? TickedPrefix + l[StepPrefix.Length..] : l));
    });

    public void Done(string task) => lists.Update(task, t =>
    {
        t[DoneKey] = true;
        t.Remove(Status);
    });

    public void InProgress(string task) => lists.Update(task, t => t[Status] = JsonValue.Create(Progress));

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

    private static bool IsStep(string line) => line.StartsWith(StepPrefix, StringComparison.Ordinal) || line.StartsWith(TickedPrefix, StringComparison.Ordinal);
}
