using System.IO;
using System.Security.Cryptography;
using System.Text.Json;
using Termilly.Desktop.Security;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Conversations;

/// <summary>An agent's conversation as last read from its place: null when it had nothing to show.</summary>
internal sealed record CachedConversation(string Agent, ConversationFile File, Conversation? Conversation);

/// <summary>What was read of the agents' conversations, kept so a start doesn't read every transcript again.</summary>
internal interface IConversationCache
{
    IReadOnlyList<CachedConversation> Load();

    void Save(IReadOnlyCollection<CachedConversation> all);
}

/// <summary>The sessions Termilly started (team members, workers), which aren't the user's own conversations.</summary>
internal interface IOwnConversations
{
    bool Contains(string agent, string session);

    /// <summary>Notes one; true when it's new.</summary>
    bool Add(string agent, string session);
}

/// <summary>
/// The cache, sealed with the history's key in the history folder: it holds what was said in the conversations, as
/// the history does. While history is locked there's none.
/// </summary>
internal sealed class SealedConversationCache(Vault vault) : IConversationCache
{
    private const string FileName = "conversations.tmc";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private string PathOf => Path.Combine(vault.HistoryDirectory, FileName);

    public IReadOnlyList<CachedConversation> Load()
    {
        if (vault.Key is not { } key || !File.Exists(PathOf))
        {
            return [];
        }
        try
        {
            return JsonSerializer.Deserialize<CachedConversation[]>(Sealed.OpenText(key, File.ReadAllBytes(PathOf)), Json) ?? [];
        }
        catch (Exception e) when (Storage.IsFileError(e) || e is JsonException or CryptographicException)
        {
            // An unreadable cache is read again from the transcripts.
            return [];
        }
    }

    public void Save(IReadOnlyCollection<CachedConversation> all)
    {
        if (vault.Key is not { } key)
        {
            return;
        }
        Directory.CreateDirectory(vault.HistoryDirectory);
        AppPaths.WriteAtomically(PathOf, Sealed.Seal(key, JsonSerializer.Serialize(all, Json)));
    }
}

/// <summary>Termilly's sessions, a line per session ("agent session") in a file in the data folder; the newest kept.</summary>
internal sealed class OwnConversationsFile(string path) : IOwnConversations
{
    /// <summary>Enough for months of team runs; the oldest go first.</summary>
    public const int MostKept = 5000;

    private readonly Lock _gate = new();
    private List<string>? _lines;
    private HashSet<string> _set = new(StringComparer.Ordinal);

    public static string DefaultPath => Path.Combine(AppPaths.DataDirectory, "own-conversations.txt");

    private static string Line(string agent, string session) => agent + " " + session;

    public bool Contains(string agent, string session)
    {
        lock (_gate)
        {
            Loaded();
            return _set.Contains(Line(agent, session));
        }
    }

    public bool Add(string agent, string session)
    {
        lock (_gate)
        {
            var lines = Loaded();
            var line = Line(agent, session);
            if (!_set.Add(line))
            {
                return false;
            }
            lines.Add(line);
            if (lines.Count > MostKept)
            {
                lines.RemoveRange(0, lines.Count - MostKept);
                _set = new HashSet<string>(lines, StringComparer.Ordinal);
            }
            Storage.Try(() => AppPaths.WriteAtomically(path, string.Join('\n', lines)));
            return true;
        }
    }

    private List<string> Loaded()
    {
        if (_lines is null)
        {
            _lines = [];
            Storage.Try(() => _lines = File.Exists(path) ? File.ReadAllLines(path).Where(l => l.Length > 0).ToList() : []);
            _set = new HashSet<string>(_lines, StringComparer.Ordinal);
        }
        return _lines;
    }
}
