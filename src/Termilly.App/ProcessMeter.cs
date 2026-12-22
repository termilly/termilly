using System.ComponentModel;
using System.Diagnostics;

namespace Termilly.Desktop;

/// <summary>A process as the system counts it: the CPU time it has used so far, its memory and when it started.</summary>
internal readonly record struct ProcessCount(TimeSpan Cpu, long Memory, DateTime Started);

/// <summary>Reads one process, or null when it ended or isn't ours to read.</summary>
internal interface IProcessCounter
{
    ProcessCount? Read(int pid);
}

internal sealed class ProcessCounter : IProcessCounter
{
    public ProcessCount? Read(int pid)
    {
        try
        {
            using var process = Process.GetProcessById(pid);
            return new ProcessCount(process.TotalProcessorTime, process.WorkingSet64, process.StartTime.ToUniversalTime());
        }
        catch (Exception e) when (e is ArgumentException or InvalidOperationException or Win32Exception or NotSupportedException)
        {
            return null;
        }
    }
}

/// <summary>A process's use since the last look: CPU in percent of one core.</summary>
internal readonly record struct ProcessReading(double Cpu, long Memory, DateTime Started);

/// <summary>
/// Turns processes' CPU times into percents: what each used since the last look, over the time between. A process first
/// seen now has used none yet. Not thread safe: one look at a time.
/// </summary>
internal sealed class ProcessMeter(IProcessCounter counter, TimeProvider clock)
{
    private const double Percent = 100;
    private Dictionary<int, ProcessCount> _last = [];
    private long _at;

    /// <summary>How long ago the last look was; null before the first.</summary>
    public TimeSpan? Age => _at == 0 ? null : clock.GetElapsedTime(_at);

    public Dictionary<int, ProcessReading> Read(IEnumerable<int> pids)
    {
        var elapsed = Age;
        _at = clock.GetTimestamp();
        var now = new Dictionary<int, ProcessCount>();
        var readings = new Dictionary<int, ProcessReading>();
        foreach (var pid in pids.Distinct())
        {
            if (counter.Read(pid) is not { } count)
            {
                continue;
            }
            now[pid] = count;
            // Another start time: the id was given to a new process since.
            var cpu = elapsed is { Ticks: > 0 } time && _last.TryGetValue(pid, out var before) && before.Started == count.Started
                ? Math.Max(0, (count.Cpu - before.Cpu) / time * Percent)
                : 0;
            readings[pid] = new ProcessReading(cpu, count.Memory, count.Started);
        }
        _last = now;
        return readings;
    }
}
