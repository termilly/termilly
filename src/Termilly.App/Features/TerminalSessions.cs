using System.Collections.Concurrent;

namespace Termilly.Desktop.Features;

/// <summary>
/// The terminals this window runs: each one's shell (here or in the background host), its root process and the
/// profile it was opened with. What else keeps something per terminal (logs, recordings, the change preview, Claude's
/// usage) follows its events.
/// </summary>
internal sealed class TerminalSessions : IDisposable
{
    private readonly ConcurrentDictionary<string, IShellSession> _sessions = new();
    // How many times each terminal's shell was started: a shell's end counts only if no start came after it.
    private readonly ConcurrentDictionary<string, int> _starts = new();
    /// <summary>Terminal id → its root process, for the busy watcher's thread (only live processes).</summary>
    private readonly ConcurrentDictionary<string, int> _pids = new();
    /// <summary>Terminal id → the profile it was opened with (SFTP and remote git need its SSH arguments).</summary>
    private readonly ConcurrentDictionary<string, SessionProfile> _profiles = new();

    /// <summary>A terminal printed something.</summary>
    public event Action<string, string>? Output;

    /// <summary>A terminal was resized (columns, rows).</summary>
    public event Action<string, int, int>? Resized;

    /// <summary>A terminal's shell is starting again (a restart, or a new one with that id): what it had is old.</summary>
    public event Action<string>? Restarting;

    /// <summary>A terminal was closed: what was kept for it goes.</summary>
    public event Action<string>? Closed;

    /// <summary>A terminal's shell ended (the terminal may stay open, its last output on screen).</summary>
    public event Action<string>? ShellEnded;

    public bool IsEmpty => _sessions.IsEmpty;

    public bool Has(string id) => _sessions.ContainsKey(id);

    public IShellSession? Get(string id) => _sessions.TryGetValue(id, out var session) ? session : null;

    /// <summary>The profile a terminal was opened with, or null.</summary>
    public SessionProfile? ProfileOf(string id) => _profiles.TryGetValue(id, out var profile) ? profile : null;

    /// <summary>Each live terminal's root process, as it is now.</summary>
    public IReadOnlyDictionary<string, int> Pids() => new Dictionary<string, int>(_pids);

    /// <summary>The terminals whose shells the background host runs.</summary>
    public IReadOnlyList<string> Hosted() => [.. _sessions.Where(s => s.Value is HostedSession).Select(s => s.Key)];

    /// <summary>The terminals whose shells the background host runs and haven't ended.</summary>
    public IReadOnlyList<string> LiveHosted() => [.. Hosted().Where(_pids.ContainsKey)];

    /// <summary>
    /// A terminal is starting (again): the shell it had ends, and it's opened with <paramref name="profile"/>. Returns
    /// this start, to ask later whether it's still the terminal's (<see cref="IsLatest"/>).
    /// </summary>
    public ShellStart Starting(string id, SessionProfile profile)
    {
        var start = new ShellStart(id, _starts.AddOrUpdate(id, 1, (_, count) => count + 1));
        _pids.TryRemove(id, out _);
        Restarting?.Invoke(id);
        if (_sessions.TryRemove(id, out var previous))
        {
            previous.Dispose();
        }
        _profiles[id] = profile;
        return start;
    }

    /// <summary>Whether no shell was started in the terminal since this one: a replaced shell's late end isn't its.</summary>
    public bool IsLatest(ShellStart start) => _starts.TryGetValue(start.Id, out var count) && count == start.Number;

    /// <param name="pid">Its root process; 0 when not known (a serial port, a network console).</param>
    public void Started(string id, IShellSession session, int pid)
    {
        _sessions[id] = session;
        if (pid > 0)
        {
            _pids[id] = pid;
        }
    }

    public void Print(string id, string data) => Output?.Invoke(id, data);

    public void Resize(string id, int columns, int rows)
    {
        Get(id)?.Resize(columns, rows);
        Resized?.Invoke(id, columns, rows);
    }

    /// <summary>A process ended: its id can be reused by an unrelated one, so it isn't watched any more.</summary>
    public void Exited(string id, int pid)
    {
        // Only the shell it has now: a replaced one's late end isn't the terminal's.
        if (_pids.TryRemove(new KeyValuePair<string, int>(id, pid)))
        {
            ShellEnded?.Invoke(id);
        }
    }

    /// <summary>The terminal was closed: its shell ends.</summary>
    public void Close(string id)
    {
        _pids.TryRemove(id, out _);
        Closed?.Invoke(id);
        if (_sessions.TryRemove(id, out var session))
        {
            session.Dispose();
        }
    }

    /// <summary>
    /// Takes a terminal out of this window's list without ending it (its shell went on elsewhere, or is gone), and
    /// returns the session it had, if any.
    /// </summary>
    public IShellSession? Forget(string id)
    {
        _sessions.TryRemove(id, out var session);
        _pids.TryRemove(id, out _);
        return session;
    }

    /// <summary>The window is closing: shells end, except those the background host keeps.</summary>
    public void Dispose()
    {
        foreach (var session in _sessions.Values.Where(s => s is not HostedSession))
        {
            session.Dispose();
        }
        _sessions.Clear();
    }
}

/// <summary>One start of a terminal's shell: the terminal, and which of its starts it was.</summary>
internal readonly record struct ShellStart(string Id, int Number);
