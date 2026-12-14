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
    private sealed record Listed(string Id, string? Title, string? Folder, long Created, long Updated);

    private readonly Dictionary<string, Listed> _listed = new(StringComparer.Ordinal);
    private DateTime _databaseWritten = DateTime.MinValue;
    private DateTimeOffset _listedAt = DateTimeOffset.MinValue;

    public string Agent => AgentKinds.OpenCode;

    public IReadOnlyList<ConversationFile> List(IReadOnlyCollection<string> folders)
    {
        if (program() is { } opencode && File.Exists(database) && Due())
        {
            foreach (var folder in Projects(folders, temporaryFolder ?? Path.GetTempPath()))
            {
                ListIn(opencode, folder);
            }
            _listedAt = clock.GetUtcNow();
        }
        return _listed.Values.Select(s => new ConversationFile(Prefix + s.Id, s.Id, 0, s.Updated)).ToArray();
    }

    /// <summary>OpenCode wrote since the last list, and that was a while ago.</summary>
    private bool Due()
    {
        var log = database + WriteAheadLog;
        var written = File.GetLastWriteTimeUtc(database);
        if (File.Exists(log) && File.GetLastWriteTimeUtc(log) > written)
        {
            written = File.GetLastWriteTimeUtc(log);
        }
        if (written <= _databaseWritten || clock.GetUtcNow() - _listedAt < ListGap)
        {
            return false;
        }
        _databaseWritten = written;
        return true;
    }

    /// <summary>
    /// One folder per repository, newest first: a worktree's stands for its repository's. Agents run in throwaway
    /// folders under <paramref name="temp"/> (tests, scratch work) are left out: each would cost a run.
    /// </summary>
    internal static IEnumerable<string> Projects(IEnumerable<string> folders, string temp)
    {
        return folders
            .Where(f => !f.StartsWith(temp, StringComparison.OrdinalIgnoreCase))
            .Select(RepositoryOf)
            .Where(Directory.Exists)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Take(MostFolders);
    }

    private static string RepositoryOf(string folder)
    {
        var parent = Path.GetDirectoryName(Path.TrimEndingDirectorySeparator(folder));
        return parent is not null && parent.EndsWith(WorktreesSuffix, StringComparison.OrdinalIgnoreCase)
            ? parent[..^WorktreesSuffix.Length]
            : folder;
    }

    private void ListIn(string opencode, string folder)
    {
        if (Run(opencode, folder, [Words.Session, Words.List, Words.Format, Words.Json, Words.Count, MostSessions]) is not JsonArray sessions)
        {
            return;
        }
        foreach (var s in sessions.OfType<JsonObject>())
        {
            if (TranscriptLines.Text(s[Fields.Id]) is { } id)
            {
                _listed[id] = new Listed(id, TranscriptLines.Text(s[Fields.Title]), TranscriptLines.Text(s[Fields.Directory]),
                    Number(s[Fields.Created]) ?? 0, Number(s[Fields.Updated]) ?? 0);
            }
        }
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

    private static long? Number(JsonNode? value) => value is JsonValue v && v.TryGetValue<long>(out var n) ? n : null;

    public Conversation? Read(ConversationFile file)
    {
        if (program() is not { } opencode || !_listed.TryGetValue(file.Session, out var listed)
            || Run(opencode, Path.GetTempPath(), [Words.Session, Words.Export, listed.Id]) is not JsonObject export)
        {
            return null;
        }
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
        var at = Number(message[Fields.Time]?[Fields.Created]);
        switch (TranscriptLines.Text(message[Fields.Type]))
        {
            case Types.User:
                built.Add(Speaker.You, TranscriptLines.Text(message[Fields.Text]), at);
                break;
            case Types.Assistant:
                built.Model = TranscriptLines.Text(message[Fields.Model]?[Fields.Id]) ?? built.Model;
                built.Add(Speaker.Agent, TranscriptLines.Words(message[Fields.Content], Types.Text), at);
                break;
        }
    }
}
