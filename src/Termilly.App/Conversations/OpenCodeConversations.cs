using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Conversations;

/// <summary>
/// OpenCode's conversations. They're in its database, read through OpenCode itself: `opencode session list` gives a
/// project's sessions (run in one of its folders), `opencode session export` one session. Each run takes a moment, so
/// they're listed again only once OpenCode wrote to its database, and not often.
/// </summary>
internal sealed class OpenCodeConversations(
    string database, IProcessRunner runner, Func<string?> program, TimeProvider clock, string? temporaryFolder = null)
    : IConversationSource
{
    private const string Prefix = "opencode:";
    private const string WriteAheadLog = "-wal";
    /// <summary>A project's sessions it lists, at most: it lists 100 when not told.</summary>
    private const string MostSessions = "1000";
    /// <summary>The projects asked, at most: the folders the user worked in last.</summary>
    private const int MostFolders = 25;
    /// <summary>Folders of one repository's worktrees are one OpenCode project: Termilly's own sit in "&lt;repo&gt;.worktrees".</summary>
    private const string WorktreesSuffix = ".worktrees";
    private static readonly TimeSpan ListGap = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan RunTimeout = TimeSpan.FromSeconds(15);

    private static class Words
    {
        public const string Session = "session";
        public const string List = "list";
        public const string Export = "export";
        public const string Format = "--format";
        public const string Json = "json";
        public const string Count = "-n";
    }

    private static class Fields
    {
        public const string Id = "id";
        public const string Title = "title";
        public const string Updated = "updated";
        public const string Created = "created";
        public const string Directory = "directory";
        public const string Messages = "messages";
        public const string Info = "info";
        public const string Model = "model";
        public const string Type = "type";
        public const string Text = "text";
        public const string Content = "content";
        public const string Time = "time";
    }

    private static class Types
    {
        public const string User = "user";
        public const string Assistant = "assistant";
        public const string Text = "text";
    }

    /// <summary>A session as its project's list gave it.</summary>
    private sealed record Listed(string Id, string Project, string? Title, string? Folder, long Created, long Updated);

    private readonly Dictionary<string, Listed> _listed = new(StringComparer.Ordinal);
    /// <summary>The projects asked since the start: one not asked yet is asked at the next look.</summary>
    private readonly HashSet<string> _asked = new(FolderNames.Comparer);
    /// <summary>Sessions a project's list no longer had, until the index hears of it.</summary>
    private readonly HashSet<string> _removed = new(StringComparer.Ordinal);
    private DateTime _databaseWritten = DateTime.MinValue;
    private DateTimeOffset _listedAt = DateTimeOffset.MinValue;

    public string Agent => AgentKinds.OpenCode;

    /// <summary>
    /// The sessions of the projects asked: never all of OpenCode's (a project not asked, or one that failed, keeps
    /// what's known of it), so only those a project's list dropped count as gone.
    /// </summary>
    public ConversationListing? List(IReadOnlyCollection<string> folders)
    {
        if (program() is not { } opencode || !File.Exists(database))
        {
            return null;
        }
        var projects = Projects(folders.Concat(_listed.Values.Select(l => l.Project)), temporaryFolder ?? Path.GetTempPath()).ToArray();
        var written = LastWritten();
        var due = written > _databaseWritten && clock.GetUtcNow() - _listedAt >= ListGap;
        var toAsk = due ? projects : projects.Where(p => !_asked.Contains(p)).ToArray();
        if (toAsk.Length > 0)
        {
            Ask(opencode, toAsk, due ? written : null);
        }
        var removed = _removed.Select(id => Prefix + id).ToArray();
        _removed.Clear();
        return new ConversationListing(_listed.Values.Select(s => new ConversationFile(Prefix + s.Id, s.Id, 0, s.Updated)).ToArray(), Complete: false, removed);
    }

    /// <summary>
    /// Asks projects for their sessions. A project that answers loses the sessions it no longer has; one that fails
    /// keeps them, and is asked again at the next look.
    /// </summary>
    private void Ask(string opencode, IReadOnlyList<string> projects, DateTime? written)
    {
        _listedAt = clock.GetUtcNow();
        var allAnswered = true;
        foreach (var project in projects)
        {
            var answered = ListIn(opencode, project);
            if (answered)
            {
                _asked.Add(project);
            }
            allAnswered &= answered;
        }
        if (allAnswered && written is { } time)
        {
            _databaseWritten = time;
        }
    }

    private DateTime LastWritten()
    {
        var log = database + WriteAheadLog;
        var written = File.GetLastWriteTimeUtc(database);
        return File.Exists(log) && File.GetLastWriteTimeUtc(log) > written ? File.GetLastWriteTimeUtc(log) : written;
    }

    /// <summary>
    /// One folder per repository, newest first: a worktree's stands for its repository's. Agents run in throwaway
    /// folders under <paramref name="temp"/> (tests, scratch work) are left out: each would cost a run.
    /// </summary>
    internal static IEnumerable<string> Projects(IEnumerable<string> folders, string temp)
    {
        return folders
            .Where(f => !f.StartsWith(temp, FolderNames.Comparison))
            .Select(RepositoryOf)
            .Distinct(FolderNames.Comparer)
            .Where(Directory.Exists)
            .Take(MostFolders);
    }

    private static string RepositoryOf(string folder)
    {
        var parent = Path.GetDirectoryName(Path.TrimEndingDirectorySeparator(folder));
        return parent is not null && parent.EndsWith(WorktreesSuffix, FolderNames.Comparison)
            ? parent[..^WorktreesSuffix.Length]
            : folder;
    }

    /// <summary>One project's sessions; false when OpenCode didn't answer.</summary>
    private bool ListIn(string opencode, string project)
    {
        if (Run(opencode, project, [Words.Session, Words.List, Words.Format, Words.Json, Words.Count, MostSessions]) is not JsonArray sessions)
        {
            return false;
        }
        var now = new HashSet<string>(StringComparer.Ordinal);
        foreach (var s in sessions.OfType<JsonObject>())
        {
            if (s[Fields.Id].AsText() is { } id && FolderNames.IsSessionId(id))
            {
                now.Add(id);
                _listed[id] = new Listed(id, project, s[Fields.Title].AsText(), s[Fields.Directory].AsText(),
                    s[Fields.Created].AsLong() ?? 0, s[Fields.Updated].AsLong() ?? 0);
            }
        }
        foreach (var gone in _listed.Values.Where(l => FolderNames.Same(l.Project, project) && !now.Contains(l.Id)).Select(l => l.Id).ToArray())
        {
            _listed.Remove(gone);
            _removed.Add(gone);
        }
        return true;
    }

    private JsonNode? Run(string opencode, string folder, IReadOnlyList<string> arguments)
    {
        try
        {
            var result = runner.Run(new ProcessRequest(opencode, arguments) { WorkingDirectory = folder, Timeout = RunTimeout });
            var text = result.Text;
            var start = text.IndexOfAny(['[', '{']);
            return result.Succeeded && start >= 0 ? JsonNode.Parse(text[start..]) : null;
        }
        catch (Exception e) when (e is ProgramMissingException or ProcessTimeoutException or JsonException)
        {
            return null;
        }
    }

    public Conversation? Read(ConversationFile file)
    {
        if (program() is not { } opencode || !_listed.TryGetValue(file.Session, out var listed))
        {
            return null;
        }
        // An export that fails (OpenCode busy, gone for a moment) is tried again: the session itself is still there.
        var export = Run(opencode, Path.GetTempPath(), [Words.Session, Words.Export, listed.Id]) as JsonObject
            ?? throw new IOException("OpenCode didn't export the session.");
        var built = new ConversationBuilder(Agent, listed.Id) { Title = listed.Title };
        built.FolderOnce(listed.Folder);
        built.Saw(listed.Created);
        built.Saw(listed.Updated);
        foreach (var message in (export[Fields.Messages] as JsonArray ?? []).OfType<JsonObject>())
        {
            ReadMessage(message, built);
        }
        return built.Build();
    }

    private static void ReadMessage(JsonObject message, ConversationBuilder built)
    {
        var at = message[Fields.Time]?[Fields.Created].AsLong();
        switch (message[Fields.Type].AsText())
        {
            case Types.User:
                built.Add(Speaker.You, message[Fields.Text].AsText(), at);
                break;
            case Types.Assistant:
                built.Model = message[Fields.Model]?[Fields.Id].AsText() ?? built.Model;
                built.Add(Speaker.Agent, TranscriptLines.Words(message[Fields.Content], Types.Text), at);
                break;
        }
    }
}
