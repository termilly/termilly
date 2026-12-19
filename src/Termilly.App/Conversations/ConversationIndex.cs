using System.IO;
using System.Text.Json;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Conversations;

/// <summary>
/// The agents' past conversations on this computer, as search sees them: read once from the transcripts, then only
/// those written since (a file's size or time changed), and kept in a cache between starts. Termilly's own sessions
/// (team members, workers) are marked as not the user's, as are those run in the temporary folder: Termilly asks
/// agents there for a terminal's name, a commit message and the like (copilot -p and opencode run don't say so).
/// </summary>
internal sealed class ConversationIndex(
    IEnumerable<IConversationSource> sources, IConversationCache cache, IOwnConversations own, TimeProvider clock,
    string? temporaryFolder = null)
{
    private readonly string _temp = Path.TrimEndingDirectorySeparator(temporaryFolder ?? Path.GetTempPath());

    /// <summary>A search asks for a fresh look at the transcripts at most this often.</summary>
    public static readonly TimeSpan RefreshGap = TimeSpan.FromSeconds(30);

    /// <summary>While a refresh reads, it tells at most this often that more was read, so search shows them as they come.</summary>
    public static readonly TimeSpan ProgressGap = TimeSpan.FromMilliseconds(400);

    private readonly IReadOnlyList<IConversationSource> _sources = sources.ToArray();
    private readonly Lock _gate = new();
    private readonly Lock _refreshing = new();
    private Dictionary<string, CachedConversation> _all = new(StringComparer.Ordinal);
    /// <summary>Folders the user was in when searching: OpenCode is asked about them too.</summary>
    private readonly HashSet<string> _seenFolders = new(FolderNames.Comparer);
    private bool _loaded;
    private long _refreshedAt;
    private volatile bool _ready;

    /// <summary>Whether the transcripts were looked at lately; when not, a search starts a refresh.</summary>
    public bool Fresh => clock.GetUtcNow().UtcTicks - Interlocked.Read(ref _refreshedAt) < RefreshGap.Ticks;

    /// <summary>Whether it has been read at least once since the start.</summary>
    public bool Ready => _ready;

    /// <summary>Notes a folder the user works in; true when it wasn't noted before.</summary>
    public bool SawFolder(string? folder)
    {
        if (string.IsNullOrWhiteSpace(folder))
        {
            return false;
        }
        lock (_gate)
        {
            return _seenFolders.Add(folder);
        }
    }

    /// <summary>Reads the cache, once.</summary>
    private void Load()
    {
        lock (_gate)
        {
            if (_loaded)
            {
                return;
            }
            _loaded = true;
            _all = cache.Load().ToDictionary(c => c.File.Key, StringComparer.Ordinal);
        }
    }

    /// <summary>
    /// Looks at the transcripts and reads those that changed; false when nothing did, or another refresh is running.
    /// <paramref name="readSome"/> runs now and then while it reads: a first read of many transcripts takes a while.
    /// </summary>
    public bool Refresh(Action? readSome = null)
    {
        if (!_refreshing.TryEnter())
        {
            return false;
        }
        try
        {
            Load();
            var changed = false;
            var told = clock.GetUtcNow().UtcTicks;
            void ReadOne()
            {
                var now = clock.GetUtcNow().UtcTicks;
                if (readSome is not null && now - told >= ProgressGap.Ticks)
                {
                    told = now;
                    readSome();
                }
            }
            foreach (var source in _sources)
            {
                changed |= RefreshSource(source, ReadOne);
            }
            Interlocked.Exchange(ref _refreshedAt, clock.GetUtcNow().UtcTicks);
            _ready = true;
            if (changed)
            {
                cache.Save(Snapshot());
            }
            return changed;
        }
        finally
        {
            _refreshing.Exit();
        }
    }

    private bool RefreshSource(IConversationSource source, Action readOne)
    {
        // Null: the agent couldn't say (OpenCode not asked yet, or it failed): what's known stays.
        if (source.List(Folders()) is not { } listing)
        {
            return false;
        }
        var changed = false;
        foreach (var file in listing.Files)
        {
            if (RefreshFile(source, file))
            {
                changed = true;
                readOne();
            }
        }
        return DropGone(source, listing) || changed;
    }

    private bool RefreshFile(IConversationSource source, ConversationFile file)
    {
        var known = Known(file.Key);
        if (known is not null && known.File == file)
        {
            return Retitle(source, known);
        }
        if (!TryRead(source, file, out var conversation))
        {
            return false; // locked or mid-write: what was read before stays, and it's read again next time
        }
        lock (_gate)
        {
            _all[file.Key] = new CachedConversation(source.Agent, file, conversation);
        }
        return true;
    }

    /// <summary>A conversation renamed apart from its transcript (Codex's index, Copilot's workspace file) takes its new name.</summary>
    private bool Retitle(IConversationSource source, CachedConversation known)
    {
        if (!source.NamesApart || known.Conversation is not { } c)
        {
            return false;
        }
        // A name taken away: the conversation is named by its first prompt again.
        var title = source.Title(known.File) ?? ConversationBuilder.Untitled(c.Turns);
        if (title == c.Info.Title)
        {
            return false;
        }
        lock (_gate)
        {
            _all[known.File.Key] = known with { Conversation = c with { Info = c.Info with { Title = title } } };
        }
        return true;
    }

    private bool DropGone(IConversationSource source, ConversationListing listing)
    {
        var keys = new HashSet<string>(listing.Files.Select(f => f.Key), StringComparer.Ordinal);
        var removed = new HashSet<string>(listing.Removed ?? [], StringComparer.Ordinal);
        lock (_gate)
        {
            var gone = _all.Values
                .Where(c => c.Agent == source.Agent && (listing.Complete ? !keys.Contains(c.File.Key) : removed.Contains(c.File.Key)))
                .Select(c => c.File.Key).ToArray();
            foreach (var key in gone)
            {
                _all.Remove(key);
            }
            return gone.Length > 0;
        }
    }

    /// <summary>
    /// Reads one conversation. A file that can't be opened now fails, to be tried again; one whose lines aren't as
    /// expected has nothing to show, and isn't read again until it changes.
    /// </summary>
    private static bool TryRead(IConversationSource source, ConversationFile file, out Conversation? conversation)
    {
        conversation = null;
        try
        {
            conversation = source.Read(file);
            return true;
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            return false;
        }
        catch (Exception e) when (e is InvalidOperationException or FormatException or JsonException)
        {
            return true;
        }
    }

    private CachedConversation? Known(string key)
    {
        lock (_gate)
        {
            return _all.GetValueOrDefault(key);
        }
    }

    private CachedConversation[] Snapshot()
    {
        lock (_gate)
        {
            return _all.Values.ToArray();
        }
    }

    /// <summary>The folders the user worked in, the latest first: OpenCode is asked about these.</summary>
    private string[] Folders()
    {
        string[] seen;
        lock (_gate)
        {
            seen = _seenFolders.ToArray();
        }
        return seen.Concat(Conversations()
                .OrderByDescending(c => c.Info.LastAt ?? 0)
                .Select(c => c.Info.Folder)
                .OfType<string>())
            .Distinct(FolderNames.Comparer)
            .ToArray();
    }

    /// <summary>Every conversation, Termilly's own marked.</summary>
    private IEnumerable<Conversation> Conversations() =>
        Snapshot().Select(c => c.Conversation).OfType<Conversation>()
            .Select(c => !c.Info.Background && IsOwn(c.Info) ? c with { Info = c.Info with { Background = true } } : c);

    private bool IsOwn(ConversationInfo info) =>
        own.Contains(info.Agent, info.Session)
        || (info.Folder is { } folder && (FolderNames.Same(folder, _temp) || folder.StartsWith(Path.EndsInDirectorySeparator(_temp) ? _temp : _temp + Path.DirectorySeparatorChar, FolderNames.Comparison)));

    public ConversationResults Search(ConversationQuery query)
    {
        Load();
        return ConversationSearch.Search(Conversations(), query, clock.GetUtcNow().ToUnixTimeMilliseconds());
    }

    /// <summary>The conversations of closed terminals, with where they have the text.</summary>
    public IReadOnlyList<ClosedConversation> Closed(IReadOnlyList<ConversationKey> keys, string text)
    {
        Load();
        return ConversationSearch.Closed(Conversations(), keys, text);
    }

    /// <summary>A conversation, for its preview; null when it isn't known.</summary>
    public Conversation? Find(string agent, string session)
    {
        Load();
        return Conversations().FirstOrDefault(c => c.Info.Agent == agent && c.Info.Session == session);
    }
}
