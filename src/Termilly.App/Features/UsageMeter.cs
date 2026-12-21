using System.ComponentModel;
using System.Diagnostics;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Platform;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// The Usage window's figures (js/usagewindow.js): this computer's, Termilly's own and its terminals'. Nothing is
/// measured unless the page asks, which it does while the window is open, here or on a paired computer.
/// </summary>
internal sealed class UsageMeter(TerminalSessions terminals, ISystemProcesses system, IProcessCounter processes, IComputerCounter computer, TimeProvider clock) : IDisposable
{
    /// <summary>Asked again this soon (two computers' windows at once), the last figures still hold.</summary>
    private static readonly TimeSpan Fresh = TimeSpan.FromSeconds(1);
    /// <summary>A look older than this says nothing of now: another is taken first, and the one that counts a little later.</summary>
    private static readonly TimeSpan Old = TimeSpan.FromSeconds(10);
    private static readonly TimeSpan FirstWait = TimeSpan.FromMilliseconds(500);

    private const string EndedAlready = "That process has ended already.";

    private readonly ProcessMeter _meter = new(processes, clock);
    private readonly SemaphoreSlim _one = new(1, 1);
    private ComputerCount? _computer;
    private ToPage.UsageMeasured? _last;

    public async Task<ToPage.UsageMeasured> MeasureAsync(string? requestId)
    {
        await _one.WaitAsync().ConfigureAwait(false);
        try
        {
            if (_last is null || _meter.Age is not { } age || age > Fresh)
            {
                if (_last is null || _meter.Age > Old)
                {
                    Look();
                    await Task.Delay(FirstWait, clock).ConfigureAwait(false);
                }
                _last = Look();
            }
            return _last with { RequestId = requestId };
        }
        finally
        {
            _one.Release();
        }
    }

    private ToPage.UsageMeasured Look()
    {
        var all = BusyWatcher.Snapshot();
        var trees = terminals.Pids().ToDictionary(t => t.Key, t => (Shell: t.Value, Below: Below(all, t.Value)));
        var engine = Below(all, Environment.ProcessId).Where(system.IsBrowserEngine).ToList();
        int[] own = [Environment.ProcessId, .. engine.Select(p => p.Id)];
        var readings = _meter.Read([.. own, .. trees.Values.SelectMany(t => t.Below.Select(p => p.Id).Prepend(t.Shell))]);
        var names = all.ToLookup(p => p.Id, p => p.Exe);
        var before = _computer;
        _computer = computer.Read();
        return new ToPage.UsageMeasured(null,
            before is { } was && _computer is { } now ? ComputerMeter.Between(was, now) : null,
            own.Sum(pid => readings.GetValueOrDefault(pid).Cpu),
            Parts(engine, readings),
            [.. trees.Select(t => TerminalOf(t.Key, t.Value.Shell, t.Value.Below, names[t.Value.Shell].FirstOrDefault() ?? "", readings))]);
    }

    private List<ProcessEntry> Below(IReadOnlyList<ProcessEntry> all, int root) =>
        Below(all, root, OperatingSystem.IsWindows() ? pid => processes.Read(pid)?.Started : null);

    /// <summary>
    /// What a process started, and what those did. With start times (Windows, which gives a dead parent's id to a new
    /// process), one older than its "parent" isn't its child, and nothing below it is either.
    /// </summary>
    internal static List<ProcessEntry> Below(IReadOnlyList<ProcessEntry> all, int root, Func<int, DateTime?>? startOf)
    {
        var children = all.ToLookup(p => p.ParentId);
        var found = new List<ProcessEntry>();
        var seen = new HashSet<int> { root };
        var open = new Queue<(int Id, DateTime? Born)>([(root, startOf?.Invoke(root))]);
        while (open.TryDequeue(out var parent))
        {
            foreach (var child in children[parent.Id])
            {
                var born = startOf?.Invoke(child.Id);
                if (born < parent.Born || !seen.Add(child.Id))
                {
                    continue;
                }
                found.Add(child);
                open.Enqueue((child.Id, born));
            }
        }
        return found;
    }

    /// <summary>Termilly's memory by part: itself, and its browser engine's processes by what each does.</summary>
    private List<AppPartUse> Parts(List<ProcessEntry> engine, Dictionary<int, ProcessReading> readings)
    {
        var parts = system.BrowserParts(engine);
        var memory = engine.GroupBy(p => parts.GetValueOrDefault(p.Id, AppParts.Engine)).ToDictionary(g => g.Key, g => g.Sum(p => readings.GetValueOrDefault(p.Id).Memory));
        memory[AppParts.App] = readings.GetValueOrDefault(Environment.ProcessId).Memory;
        return [.. AppParts.All.Where(memory.ContainsKey).Select(part => new AppPartUse(part, memory[part]))];
    }

    private static TerminalUse TerminalOf(string id, int shell, List<ProcessEntry> below, string shellName, Dictionary<int, ProcessReading> readings)
    {
        var uses = below.Prepend(new ProcessEntry(shell, 0, shellName)).Where(p => readings.ContainsKey(p.Id)).Select(p =>
        {
            var r = readings[p.Id];
            return new ProcessUse(p.Id, p.Exe, r.Cpu, r.Memory, new DateTimeOffset(r.Started).ToUnixTimeMilliseconds(), p.Id == shell);
        }).ToList();
        return new TerminalUse(id, uses.Sum(p => p.Cpu), uses.Sum(p => p.Memory), uses);
    }

    /// <summary>
    /// Ends a process and what it started, when it still is the one the page showed (its start time) and runs in that
    /// terminal, below its shell. Returns what went wrong, or null.
    /// </summary>
    public string? End(string terminal, int pid, long started)
    {
        if (!terminals.Pids().TryGetValue(terminal, out var shell)
            || !Below(BusyWatcher.Snapshot(), shell).Any(p => p.Id == pid))
        {
            return EndedAlready;
        }
        try
        {
            using var process = Process.GetProcessById(pid);
            // Held from here on, its id can't go to another process on Windows: the one checked is the one ended.
            _ = process.SafeHandle;
            if (new DateTimeOffset(process.StartTime).ToUnixTimeMilliseconds() != started)
            {
                return EndedAlready;
            }
            process.Kill(entireProcessTree: true);
            return null;
        }
        catch (ArgumentException)
        {
            return null; // it ended by itself just now
        }
        catch (Exception e) when (e is Win32Exception or InvalidOperationException or AggregateException)
        {
            return $"It couldn’t be ended: {e.Message}";
        }
    }

    public void Dispose() => _one.Dispose();
}

/// <summary>The Usage window's messages.</summary>
internal sealed class UsageHandler(PageChannel page, TerminalSessions terminals, UsageMeter meter, ServerMeter servers) : IMessageHandler
{
    public void Register(MessageRouter router)
    {
        router.On<FromPage.UsageMeasure>(m => Task.Run(() => MeasureAsync(m)));
        router.On<FromPage.UsageServer>(m => Task.Run(() => ServerAsync(m)));
        router.On<FromPage.UsageEndProcess>(m => Task.Run(() => page.Post(new ToPage.UsageProcessEnded(m.RequestId, meter.End(m.Id, m.Pid, m.Started)))));
    }

    private async Task MeasureAsync(FromPage.UsageMeasure m)
    {
        try
        {
            page.Post(await meter.MeasureAsync(m.RequestId).ConfigureAwait(false));
        }
        catch (Exception e) when (e is Win32Exception or InvalidOperationException || Storage.IsFileError(e))
        {
            page.Post(new ToPage.UsageMeasured(m.RequestId, null, 0, [], [])); // the processes couldn't be listed this time
        }
    }

    private async Task ServerAsync(FromPage.UsageServer m) =>
        page.Post(new ToPage.UsageServerMeasured(m.RequestId,
            SshServer.Of(terminals.ProfileOf(m.Id)) is { } server ? await servers.ReadAsync(server).ConfigureAwait(false) : null));
}
