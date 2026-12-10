using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;
using Termilly.Shared;

namespace Termilly.Desktop.Features;

/// <summary>
/// The compact view's lines (js/compact.js): for each terminal whose view is on, its agent session's file, followed as
/// it grows. A view that's switched on gets every line so far, then only what's new or changed. A session whose file
/// isn't written yet (a new session, before its first prompt) is looked for again until it is.
/// </summary>
internal sealed class CompactFeed : IMessageHandler, IDisposable
{
    /// <summary>How often the followed files are read: a file that hasn't grown costs a size check.</summary>
    private static readonly TimeSpan Interval = TimeSpan.FromMilliseconds(500);
    /// <summary>A file not written yet is looked for every this many reads (a search of the agent's folders).</summary>
    private const int FindEvery = 4;

    private readonly Action<ToPage.CompactLines> _post;
    private readonly Func<string, string, ICompactSource?> _sources;
    private readonly Dictionary<string, Follow> _panes = new(StringComparer.Ordinal);
    private readonly Lock _lock = new();
    private readonly IRepeating _reads;
    private int _ticking;
    /// <summary>Set once the feed is disposed: no read starts after, so nothing is opened that nobody would end.</summary>
    private bool _disposed;

    public CompactFeed(PageChannel page, AgentSessionReaders sessions, TerminalSessions terminals, IProgramStarter programs)
        : this(page.Post, (pane, agent) => SourceOf(sessions, SshServer.Of(terminals.ProfileOf(pane)), agent, programs), work => new TimerRepeating(work))
    {
    }

    /// <param name="post">Sends the page its lines.</param>
    /// <param name="sources">Where an agent (its id) keeps the sessions of a terminal (its id); null for one the view can't read.</param>
    /// <param name="repeat">What reads the files again and again while a view is on (tests tick by hand instead).</param>
    internal CompactFeed(Action<ToPage.CompactLines> post, Func<string, string, ICompactSource?> sources, Func<Action, IRepeating> repeat)
    {
        (_post, _sources) = (post, sources);
        _reads = repeat(Tick);
    }

    /// <summary>Where an agent keeps its sessions: on this computer, or for an SSH terminal on its server.</summary>
    internal static ICompactSource? SourceOf(AgentSessionReaders sessions, SshServer? server, string agent, IProgramStarter programs) =>
        server is null ? sessions.Of(agent)?.Compact : sessions.Of(agent)?.CompactOnServer?.Invoke(server, programs);

    public void Register(MessageRouter router) => router.On<FromPage.CompactWatch>(Watch);

    /// <summary>A terminal's view switched on (or to a new session), or off (no session).</summary>
    public void Watch(FromPage.CompactWatch m)
    {
        lock (_lock)
        {
            if (string.IsNullOrEmpty(m.Session))
            {
                Forget(m.Id);
            }
            else if (_panes.TryGetValue(m.Id, out var known) && known.Session == m.Session)
            {
                known.AskForAll(); // the view came back: it gets every line again
            }
            else
            {
                Forget(m.Id);
                _panes[m.Id] = new Follow(m.Session, AgentDefinitions.Named(m.Agent) is { } agent ? _sources(m.Id, agent.Id) : null);
            }
            if (_panes.Count == 0)
            {
                _reads.Stop();
            }
            else
            {
                _reads.Start(Interval);
            }
        }
    }

    /// <summary>Stops following a terminal's session (under the lock).</summary>
    private void Forget(string pane)
    {
        if (_panes.Remove(pane, out var gone))
        {
            gone.Gone = true;
            gone.Opened?.Dispose();
        }
    }

    /// <summary>Reads every followed file once and sends what changed (the timer's work; tests call it directly).</summary>
    public void Tick()
    {
        if (Volatile.Read(ref _disposed) || Interlocked.Exchange(ref _ticking, 1) == 1)
        {
            return;
        }
        try
        {
            List<(string Pane, Follow Follow)> panes;
            lock (_lock)
            {
                panes = _panes.Select(p => (p.Key, p.Value)).ToList();
            }
            foreach (var (pane, follow) in panes)
            {
                if (Read(follow) is { } message && Still(pane, follow))
                {
                    _post(message with { Id = pane });
                }
            }
        }
        finally
        {
            Volatile.Write(ref _ticking, 0);
        }
    }

    /// <summary>Whether the terminal still follows this session (it may have switched off while its file was read).</summary>
    private bool Still(string pane, Follow follow)
    {
        lock (_lock)
        {
            return _panes.GetValueOrDefault(pane) == follow;
        }
    }

    /// <summary>What a session's view needs now: every line (it was switched on), what changed, or nothing.</summary>
    private static ToPage.CompactLines? Read(Follow follow)
    {
        if (follow.Opened is null && follow.Misses++ % FindEvery == 0)
        {
            follow.Opened = follow.Source?.Open(follow.Session);
        }
        if (follow.Opened is null)
        {
            return follow.TakeSendAll() ? new ToPage.CompactLines("", follow.Session, [], Reset: true) : null;
        }
        follow.Opened.Read(follow.Log);
        if (follow.Gone)
        {
            follow.Opened.Dispose(); // switched off while it was opened or read: whatever it opened ends
            return null;
        }
        if (follow.TakeSendAll())
        {
            follow.Log.ClearChanged();
            return new ToPage.CompactLines("", follow.Session, follow.Log.All(), Reset: true);
        }
        var changed = follow.Log.TakeChanged();
        return changed.Count == 0 ? null : new ToPage.CompactLines("", follow.Session, changed, Reset: false);
    }

    public void Dispose()
    {
        Volatile.Write(ref _disposed, true);
        _reads.Dispose();
        lock (_lock)
        {
            foreach (var pane in _panes.Keys.ToList())
            {
                Forget(pane);
            }
        }
    }

    /// <summary>One followed session: its file (once found), what was read of it, and whether the view needs it all.</summary>
    private sealed class Follow(string session, ICompactSource? source)
    {
        public string Session { get; } = session;
        public ICompactSource? Source { get; } = source;
        public CompactLog Log { get; } = new();
        public ICompactSession? Opened { get; set; }
        public int Misses { get; set; }
        /// <summary>No view follows it any more; set under the feed's lock, read by the reads.</summary>
        public bool Gone { get => Volatile.Read(ref _gone); set => Volatile.Write(ref _gone, value); }
        private bool _gone;
        /// <summary>1 while the view needs every line (it was just switched on), even none, so it can say so.</summary>
        private int _sendAll = 1;

        public void AskForAll() => Volatile.Write(ref _sendAll, 1);

        public bool TakeSendAll() => Interlocked.Exchange(ref _sendAll, 0) == 1;
    }
}
