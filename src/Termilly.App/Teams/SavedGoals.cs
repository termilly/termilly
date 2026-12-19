using System.IO;
using System.Text.Json;
using Termilly.Desktop.Security;

namespace Termilly.Desktop.Teams;

/// <summary>A goal kept to start team runs from again: its words, what was picked for it, and the team, folder, branch and check. No schedule.</summary>
/// <param name="Files">Paths of the Markdown files picked.</param>
/// <param name="Tasks">Ids of the To do tasks picked.</param>
/// <param name="Issues">The GitHub issues picked, as owner/repo#number.</param>
/// <param name="AllowEverything">The start page's Allow everything; off in a goal saved before there was one.</param>
internal sealed record SavedGoal(
    string Id, string Name, string Goal = "", IReadOnlyList<string> Files = null!, IReadOnlyList<string> Tasks = null!, IReadOnlyList<string> Issues = null!,
    string TeamId = "", string Folder = "", string Branch = "", string Check = "", bool AllowEverything = false)
{
    /// <summary>The same goal with the lists a partial file left out as empty ones.</summary>
    public SavedGoal Whole() => this with { Files = Files ?? [], Tasks = Tasks ?? [], Issues = Issues ?? [] };
}

/// <summary>The goals you saved on the start page; renamed and deleted in Settings › Teams.</summary>
internal interface ISavedGoals
{
    IReadOnlyList<SavedGoal> All();
    /// <summary>Adds a goal, or replaces the one with its id.</summary>
    void Save(SavedGoal goal);
    void Rename(string id, string name);
    void Delete(string id);
}

/// <summary>saved-goals.json beside teams.json, written the same way.</summary>
internal sealed class SavedGoalsFile(string path) : ISavedGoals
{
    public const string FileName = "saved-goals.json";
    private readonly Lock _lock = new();

    public IReadOnlyList<SavedGoal> All()
    {
        lock (_lock)
        {
            return Read();
        }
    }

    public void Save(SavedGoal goal)
    {
        lock (_lock)
        {
            var goals = Read();
            var at = goals.FindIndex(g => g.Id == goal.Id);
            if (at < 0)
            {
                goals.Add(goal.Whole());
            }
            else
            {
                goals[at] = goal.Whole();
            }
            Write(goals);
        }
    }

    public void Rename(string id, string name)
    {
        lock (_lock)
        {
            var goals = Read();
            var at = goals.FindIndex(g => g.Id == id);
            if (at >= 0)
            {
                goals[at] = goals[at] with { Name = name };
                Write(goals);
            }
        }
    }

    public void Delete(string id)
    {
        lock (_lock)
        {
            var goals = Read();
            if (goals.RemoveAll(g => g.Id == id) > 0)
            {
                Write(goals);
            }
        }
    }

    private List<SavedGoal> Read()
    {
        try
        {
            var read = File.Exists(path) ? JsonSerializer.Deserialize<List<SavedGoal>>(File.ReadAllText(path), TeamJson.Options) : null;
            return [.. (read ?? []).OfType<SavedGoal>().Select(g => g.Whole())];
        }
        catch (JsonException)
        {
            return []; // a damaged file: no saved goals, as with teams.json
        }
    }

    private void Write(List<SavedGoal> goals) => AppPaths.WriteAtomically(path, JsonSerializer.Serialize(goals, TeamJson.Options));
}
