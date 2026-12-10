using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using Termilly.Desktop.Security;
using Termilly.Shared;

namespace Termilly.Desktop;

/// <summary>
/// The To do lists, kept by the host in todo.tmw so it can read and change them itself (an agent team's plan becomes
/// a task's sub-items, ticked as tasks land). A list belongs to a terminal or a workspace, by its id. The page still
/// edits its copy and saves it with the workspaces; each save is kept here, and a change made here is sent to the page.
/// A list changed here gets a higher rev, and a page copy saved with an older rev (from before it got the change) is
/// ignored, so a save already on its way can't undo it.
/// </summary>
internal sealed class TodoLists(Vault vault)
{
    private const string FileName = "todo.tmw";
    private const string TasksKey = "tasks";
    private const string RevKey = "tasksRev";
    private const string IdKey = "id";
    private const string FilesKey = "files";
    private const string FileNameKey = "name";
    private static readonly string[] Owners = ["workspaces", "tabs"];

    private readonly Lock _lock = new();
    private Dictionary<string, KeptList> _lists = [];
    private bool _kept;

    /// <summary>A list changed by the host: the page puts these tasks on its owner.</summary>
    internal sealed record ListChange(string Owner, JsonArray Tasks, int Rev);

    private sealed record KeptList(JsonArray Tasks, int Rev);

    private sealed record Saved(Dictionary<string, KeptListFile> Lists);

    private sealed record KeptListFile(JsonArray Tasks, int Rev);

    /// <summary>A list the host changed, for the page.</summary>
    public event Action<ListChange>? Changed;

    private string Path => vault.PathOf(FileName);

    /// <summary>Reads todo.tmw; none yet (an older version's data) means the page's saved workspaces are used as they are.</summary>
    public void Load()
    {
        using var doc = vault.ReadJson(Path);
        lock (_lock)
        {
            _kept = doc is not null;
            _lists = doc?.Deserialize<Saved>(JsonOptions)?.Lists.ToDictionary(p => p.Key, p => new KeptList(p.Value.Tasks, p.Value.Rev)) ?? [];
        }
    }

    /// <summary>The saved workspaces with the kept lists on their terminals and workspaces (unchanged before any is kept).</summary>
    public JsonNode Merge(JsonElement saved)
    {
        var node = JsonNode.Parse(saved.GetRawText())!;
        lock (_lock)
        {
            if (!_kept)
            {
                return node;
            }
            foreach (var owner in OwnersIn(node))
            {
                var id = owner[IdKey].AsText();
                if (id is not null && _lists.TryGetValue(id, out var list))
                {
                    owner[TasksKey] = list.Tasks.DeepClone();
                    owner[RevKey] = list.Rev;
                }
            }
        }
        return node;
    }

    /// <summary>Keeps the lists in a state the page saved; a list the host changed since that copy was made stays as the host has it.</summary>
    public void Keep(JsonElement state)
    {
        var node = JsonNode.Parse(state.GetRawText())!;
        lock (_lock)
        {
            var next = new Dictionary<string, KeptList>();
            foreach (var owner in OwnersIn(node))
            {
                if (owner[IdKey].AsText() is not { } id)
                {
                    continue;
                }
                var rev = owner[RevKey].AsInt() ?? 0;
                next[id] = _lists.TryGetValue(id, out var mine) && mine.Rev > rev
                    ? mine
                    : new KeptList(owner[TasksKey] as JsonArray ?? [], rev);
            }
            _lists = next;
            _kept = true;
            Write();
        }
    }

    /// <summary>A task by its id, in any list (a copy: change it through <see cref="Update"/>).</summary>
    public JsonObject? Find(string taskId)
    {
        lock (_lock)
        {
            return FindIn(taskId)?.Task.DeepClone().AsObject();
        }
    }

    /// <summary>The terminal or workspace whose list holds the task.</summary>
    public string? OwnerOf(string taskId)
    {
        lock (_lock)
        {
            return FindIn(taskId)?.Owner;
        }
    }

    /// <summary>The names of the files each task has, by the task's id; null before any list was read, when nothing is known.</summary>
    public IReadOnlyDictionary<string, IReadOnlySet<string>>? FilesByTask()
    {
        lock (_lock)
        {
            if (!_kept)
            {
                return null;
            }
            var files = new Dictionary<string, IReadOnlySet<string>>();
            foreach (var task in _lists.Values.SelectMany(list => list.Tasks).OfType<JsonObject>())
            {
                if (task[IdKey].AsText() is { } id)
                {
                    files[id] = (task[FilesKey] as JsonArray ?? []).Select(file => file?[FileNameKey].AsText()).OfType<string>().ToHashSet();
                }
            }
            return files;
        }
    }

    /// <summary>Changes a task where it is; false when there's no such task.</summary>
    public bool Update(string taskId, Action<JsonObject> change)
    {
        ListChange sent;
        lock (_lock)
        {
            if (FindIn(taskId) is not { } found)
            {
                return false;
            }
            change(found.Task);
            sent = Bump(found.Owner);
        }
        Changed?.Invoke(sent);
        return true;
    }

    /// <summary>Adds a task on top of a terminal's or workspace's list, where the page puts a new one.</summary>
    public void Add(string owner, JsonObject task)
    {
        ListChange sent;
        lock (_lock)
        {
            if (!_lists.TryGetValue(owner, out var list))
            {
                list = new KeptList([], 0);
                _lists[owner] = list;
            }
            list.Tasks.Insert(0, task);
            sent = Bump(owner);
        }
        Changed?.Invoke(sent);
    }

    private ListChange Bump(string owner)
    {
        var list = _lists[owner];
        var bumped = list with { Rev = list.Rev + 1 };
        _lists[owner] = bumped;
        _kept = true;
        Write();
        return new ListChange(owner, bumped.Tasks.DeepClone().AsArray(), bumped.Rev);
    }

    private (string Owner, JsonObject Task)? FindIn(string taskId)
    {
        foreach (var (owner, list) in _lists)
        {
            foreach (var task in list.Tasks)
            {
                if (task is JsonObject o && o[IdKey].AsText() == taskId)
                {
                    return (owner, o);
                }
            }
        }
        return null;
    }

    private void Write()
    {
        var saved = new Saved(_lists.ToDictionary(p => p.Key, p => new KeptListFile(p.Value.Tasks, p.Value.Rev)));
        vault.WriteSealed(Path, JsonSerializer.Serialize(saved, JsonOptions), keepPrevious: true);
    }

    private static IEnumerable<JsonObject> OwnersIn(JsonNode state) =>
        Owners.SelectMany(key => state[key] as JsonArray ?? []).OfType<JsonObject>();

    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };
}
