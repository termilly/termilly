using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>A computer's counters: the CPU time spent working and in all since it started (any unit), and its memory in bytes.</summary>
internal readonly record struct ComputerCount(ulong Busy, ulong Total, long MemoryUsed, long MemoryTotal);

/// <summary>Reads this computer's counters; null where the system doesn't tell.</summary>
internal interface IComputerCounter
{
    ComputerCount? Read();
}

/// <summary>Turns two looks at a computer's counters into its use.</summary>
internal static class ComputerMeter
{
    private const double Percent = 100;

    public static ComputerUse Between(ComputerCount before, ComputerCount now)
    {
        var total = now.Total > before.Total ? now.Total - before.Total : 0;
        var busy = now.Busy > before.Busy ? now.Busy - before.Busy : 0;
        return new ComputerUse(total == 0 ? 0 : Math.Min(Percent, Percent * busy / total), now.MemoryUsed, now.MemoryTotal);
    }
}

/// <summary>Linux's counters as text: /proc/stat's first line and /proc/meminfo (a server's come the same way, over ssh).</summary>
internal static class ProcCounters
{
    private const string CpuLine = "cpu ";
    private const string MemTotal = "MemTotal:";
    private const string MemAvailable = "MemAvailable:";
    private const long BytesPerKb = 1024;
    /// <summary>In /proc/stat's line: user, nice, system, idle, iowait, irq, softirq, steal; then guest times, already in user.</summary>
    private const int CountedTimes = 8;
    private const int IdleAt = 3;
    private const int IoWaitAt = 4;

    /// <summary>The CPU times of every "cpu " line, in order.</summary>
    public static List<(ulong Busy, ulong Total)> Cpu(string text) => [.. text.Split('\n').Where(l => l.StartsWith(CpuLine, StringComparison.Ordinal)).Select(OfLine)];

    private static (ulong Busy, ulong Total) OfLine(string line)
    {
        var times = line.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Skip(1).Take(CountedTimes)
            .Select(t => ulong.TryParse(t, CultureInfo.InvariantCulture, out var n) ? n : 0).ToArray();
        var total = times.Aggregate(0UL, (sum, t) => sum + t);
        return (total - times.ElementAtOrDefault(IdleAt) - times.ElementAtOrDefault(IoWaitAt), total);
    }

    /// <summary>Memory in use and in all, in bytes; null when the text says neither.</summary>
    public static (long Used, long Total)? Memory(string text)
    {
        long? Kb(string name) => text.Split('\n').FirstOrDefault(l => l.StartsWith(name, StringComparison.Ordinal)) is { } line
            && long.TryParse(line[name.Length..].Trim().Split(' ')[0], CultureInfo.InvariantCulture, out var kb) ? kb : null;
        return Kb(MemTotal) is { } total && Kb(MemAvailable) is { } free ? ((total - free) * BytesPerKb, total * BytesPerKb) : null;
    }
}

/// <summary>This computer's counters, on Windows, Linux and macOS.</summary>
internal sealed class ComputerCounter : IComputerCounter
{
    private const string ProcStat = "/proc/stat";
    private const string ProcMeminfo = "/proc/meminfo";

    public ComputerCount? Read() =>
        OperatingSystem.IsWindows() ? ReadWindows() : OperatingSystem.IsMacOS() ? ReadMac() : ReadLinux();

    private static ComputerCount? ReadLinux()
    {
        try
        {
            return ProcCounters.Cpu(File.ReadAllText(ProcStat)) is [var cpu, ..] && ProcCounters.Memory(File.ReadAllText(ProcMeminfo)) is { } memory
                ? new ComputerCount(cpu.Busy, cpu.Total, memory.Used, memory.Total)
                : null;
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            return null;
        }
    }

    // ---- Windows ----

    private static ComputerCount? ReadWindows()
    {
        var memory = new MemoryStatus { Length = (uint)Marshal.SizeOf<MemoryStatus>() };
        // The kernel's time holds the idle time too.
        return GetSystemTimes(out var idle, out var kernel, out var user) && GlobalMemoryStatusEx(ref memory)
            ? new ComputerCount(kernel + user - idle, kernel + user, (long)(memory.TotalPhysical - memory.AvailablePhysical), (long)memory.TotalPhysical)
            : null;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MemoryStatus
    {
        public uint Length;
        public uint Load;
        public ulong TotalPhysical;
        public ulong AvailablePhysical;
        public ulong TotalPageFile;
        public ulong AvailablePageFile;
        public ulong TotalVirtual;
        public ulong AvailableVirtual;
        public ulong AvailableExtendedVirtual;
    }

    /// <summary>FILETIMEs, read as the 64-bit numbers they are.</summary>
    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetSystemTimes(out ulong idle, out ulong kernel, out ulong user);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GlobalMemoryStatusEx(ref MemoryStatus status);

    // ---- macOS: Mach's host statistics ----

    private const int HostCpuLoad = 3;
    private const int HostVm64 = 4;
    /// <summary>host_cpu_load_info: user, system, idle, nice.</summary>
    private const int CpuStates = 4;
    private const int IdleState = 2;
    /// <summary>vm_statistics64 in 32-bit words, and where its page counts are.</summary>
    private const int VmWords = 38;
    private const int WiredWord = 3;
    private const int PurgeableWord = 22;
    private const int CompressorWord = 32;
    private const int InternalWord = 35;

    /// <summary>This Mac's port, asked for once: each asking takes a reference that would have to be given back.</summary>
    private static readonly Lazy<uint> Host = new(mach_host_self);

    private static ComputerCount? ReadMac()
    {
        var host = Host.Value;
        var ticks = new uint[CpuStates];
        var vm = new uint[VmWords];
        uint cpuWords = CpuStates, vmWords = VmWords;
        if (host_statistics64(host, HostCpuLoad, ticks, ref cpuWords) != 0 || host_statistics64(host, HostVm64, vm, ref vmWords) != 0)
        {
            return null;
        }
        var total = ticks.Aggregate(0UL, (sum, t) => sum + t);
        // Memory used as Activity Monitor counts it: the apps' (without what they'd give back), wired and compressed.
        var pages = (long)vm[InternalWord] - vm[PurgeableWord] + vm[WiredWord] + vm[CompressorWord];
        return new ComputerCount(total - ticks[IdleState], total, pages * Environment.SystemPageSize, GC.GetGCMemoryInfo().TotalAvailableMemoryBytes);
    }

    [DllImport("libSystem.dylib")]
    private static extern uint mach_host_self();

    [DllImport("libSystem.dylib")]
    private static extern int host_statistics64(uint host, int flavor, uint[] info, ref uint count);
}
