using System.Collections.Concurrent;

namespace Termilly.Desktop.Features;

/// <summary>
/// The shells started before the page was up (<see cref="EarlyShell"/>), by terminal, until the page opens each
/// terminal and takes its shell over. One the page never opens (its terminal was closed meanwhile) is ended a while
/// after the start, so nothing runs unseen.
/// </summary>
internal sealed class EarlyShells(TerminalSessions terminals) : IDisposable
{
    /// <summary>How long a shell waits for the page to take it over.</summary>
    private static readonly TimeSpan WaitForPage = TimeSpan.FromMinutes(2);

    private readonly ConcurrentDictionary<string, EarlyShell> _shells = new();
    private Timer? _expire;

    /// <summary>The terminals whose shells wait for the page: the page doesn't type their start commands.</summary>
    public string[] Ids => [.. _shells.Keys];

    public void Add(string id, EarlyShell shell)
    {
        _shells[id] = shell;
        _expire ??= new Timer(_ => EndUnclaimed(), null, WaitForPage, Timeout.InfiniteTimeSpan);
    }

    /// <summary>The terminal's early shell while it waits for the page; null when it has none.</summary>
    public EarlyShell? Get(string id) => _shells.TryGetValue(id, out var shell) ? shell : null;

    private readonly Lock _gate = new();

    /// <summary>
    /// The terminal's early shell, opened by the page, which takes it over (once its agent is drawn); null when it has
    /// none. In one step with the expiry, so one opened is never ended as unclaimed.
    /// </summary>
    public EarlyShell? Open(string id)
    {
        lock (_gate)
        {
            if (Get(id) is { } shell)
            {
                shell.Opened = true;
                return shell;
            }
            return null;
        }
    }

    /// <summary>The terminal's early shell, now the page's; null when it has none.</summary>
    public EarlyShell? Take(string id) => _shells.TryRemove(id, out var shell) ? shell : null;

    private void EndUnclaimed()
    {
        List<(string Id, EarlyShell Shell)> unclaimed = [];
        lock (_gate)
        {
            foreach (var id in _shells.Keys)
            {
                if (Get(id) is { Opened: false } && Take(id) is { } shell)
                {
                    unclaimed.Add((id, shell));
                }
            }
        }
        foreach (var (id, shell) in unclaimed)
        {
            shell.Dispose();
            terminals.Close(id);
        }
    }

    public void Dispose()
    {
        _expire?.Dispose();
        foreach (var shell in _shells.Values)
        {
            shell.Dispose();
        }
    }
}
