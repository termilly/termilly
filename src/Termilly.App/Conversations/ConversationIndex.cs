namespace Termilly.Desktop.Conversations;

/// <summary>
/// The agents' past conversations on this computer, as search sees them: read once from the transcripts, then only
/// those written since (a file's size or time changed), and kept in a cache between starts. Termilly's own sessions
/// (team members, workers) are marked as not the user's.
/// </summary>
internal sealed class ConversationIndex(
    IEnumerable<IConversationSource> sources, IConversationCache cache, IOwnConversations own, TimeProvider clock)
{
    /// <summary>A search asks for a fresh look at the transcripts at most this often.</summary>
    public static readonly TimeSpan RefreshGap = TimeSpan.FromSeconds(30);

    private readonly IReadOnlyList<IConversationSource> _sources = sources.ToArray();
    private readonly Lock _gate = new();
    private readonly Lock _refreshing = new();
    private Dictionary<string, CachedConversation> _all = new(StringComparer.Ordinal);
    private bool _loaded;
    private DateTimeOffset _refreshedAt = DateTimeOffset.MinValue;

    /// <summary>Whether the transcripts were looked at lately; when not, a search starts a refresh.</summary>
    public bool Fresh => clock.GetUtcNow() - _refreshedAt < RefreshGap;

    /// <summary>Whether it has been read at least once since the start.</summary>
    public bool Ready { get; private set; }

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
    /// </summary>
    public bool Refresh()
    {
        if (!_refreshing.TryEnter())
        {
            return false;
        }
        try
        {
            Load();
            var changed = false;
            foreach (var source in _sources)
            {
                changed |= RefreshSource(source);
            }
            _refreshedAt = clock.GetUtcNow();
            Ready = true;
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

    private bool RefreshSource(IConversationSource source)
    {
        var files = source.List(Folders());
        var keys = new HashSet<string>(files.Select(f => f.Key), StringComparer.Ordinal);
        var changed = false;
        foreach (var file in files)
        {
            if (Known(file.Key) is { } known && known.File == file)
            {
                continue;
            }
            var conversation = ReadSafely(source, file);
            lock (_gate)
            {
                _all[file.Key] = new CachedConversation(source.Agent, file, conversation);
            }
            changed = true;
        }
        lock (_gate)
        {
            var gone = _all.Values.Where(c => c.Agent == source.Agent && !keys.Contains(c.File.Key))
                .Select(c => c.File.Key).ToArray();
            foreach (var key in gone)
            {
                _all.Remove(key);
            }
            return changed || gone.Length > 0;
        }
    }

    private static Conversation? ReadSafely(IConversationSource source, ConversationFile file)
    {
        try
        {
            return source.Read(file);
        }
        catch (Exception e) when (Services.Storage.IsFileError(e))
        {
            return null; // gone or locked since it was listed: read again next time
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

    /// <summary>The folders conversations were in, the latest first: OpenCode is asked about these.</summary>
    private string[] Folders() => Conversations()
        .OrderByDescending(c => c.Info.LastAt ?? 0)
        .Select(c => c.Info.Folder)
        .OfType<string>()
        .Distinct(StringComparer.OrdinalIgnoreCase)
        .ToArray();

    /// <summary>Every conversation, Termilly's own marked.</summary>
    private IEnumerable<Conversation> Conversations() =>
        Snapshot().Select(c => c.Conversation).OfType<Conversation>()
            .Select(c => !c.Info.Background && own.Contains(c.Info.Agent, c.Info.Session) ? c with { Info = c.Info with { Background = true } } : c);

    public ConversationResults Search(ConversationQuery query)
    {
        Load();
        return ConversationSearch.Search(Conversations(), query, clock.GetUtcNow().ToUnixTimeMilliseconds());
    }

    /// <summary>A conversation's turns, for its preview; null when it isn't known.</summary>
    public Conversation? Find(string agent, string session)
    {
        Load();
        return Conversations().FirstOrDefault(c => c.Info.Agent == agent && c.Info.Session == session);
    }
}
