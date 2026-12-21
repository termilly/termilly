using System.Net;
using System.Runtime.InteropServices;

namespace Termilly.Desktop;

/// <summary>
/// The ports a terminal's programs listen on, for its sidebar row (js/gitstatus.js): the TCP sockets in the listening
/// state with the process that owns each, and which terminal each process belongs to through its process tree. Read
/// from Windows itself: no WMI, no extra packages.
/// </summary>
internal static class Ports
{
    /// <summary>Address families: IPv4 and IPv6.</summary>
    private const int AF_INET = 2, AF_INET6 = 23;
    private const int MIB_TCP_STATE_LISTEN = 2;
    private const int TCP_TABLE_OWNER_PID_ALL = 5;
    private const int SystemProcessInformation = 5;
    private const uint STATUS_INFO_LENGTH_MISMATCH = 0xC0000004;
    /// <summary>The process list's buffer: its first size, what is added when it was too small, and how often to retry.</summary>
    private const int ProcessListStartSize = 1 << 19, ProcessListSlack = 1 << 16, ProcessListAttempts = 4;
    /// <summary>Room for rows added between asking the table's size and reading it.</summary>
    private const int TableSlack = 4096;
    /// <summary>A table starts with its row count.</summary>
    private const int CountSize = sizeof(int);
    private const int IPv4Size = 4;
    private const int IPv6Size = 16;

    /// <summary>MIB_TCPROW_OWNER_PID's layout: state, local address, port, ..., owning process.</summary>
    private static class Row4
    {
        public const int State = 0, Address = 4, Port = 8, Pid = 20, Size = 24;
    }

    /// <summary>MIB_TCP6ROW_OWNER_PID's layout: local address first, then its scope, port, ..., state, owning process.</summary>
    private static class Row6
    {
        public const int Address = 0, Port = 20, State = 48, Pid = 52, Size = 56;
    }

    /// <summary>SYSTEM_PROCESS_INFORMATION's layout in a 64-bit process, the only kind Termilly is built as.</summary>
    private static class ProcessInfo
    {
        public const int NextEntry = 0, StartTime = 0x20, Pid = 0x50, ParentPid = 0x58;
    }

    /// <summary>A port's two bytes, swapped from network order.</summary>
    private const int ByteBits = 8;
    private const int ByteMask = 0xFF;
    /// <summary>A TCP socket waiting for connections, and the process that owns it.</summary>
    public sealed record Listener(string Address, int Port, int Pid);

    /// <summary>Every listening TCP socket (IPv4 and IPv6) with its process.</summary>
    public static IReadOnlyList<Listener> Listening()
    {
        var list = new List<Listener>();
        foreach (var (family, v6) in new[] { (AF_INET, false), (AF_INET6, true) })
        {
            ReadTcpTable(family, (buffer, offset) =>
            {
                // MIB_TCPROW_OWNER_PID (24 bytes) or MIB_TCP6ROW_OWNER_PID (56 bytes).
                var state = Marshal.ReadInt32(buffer, offset + (v6 ? Row6.State : Row4.State));
                if (state == MIB_TCP_STATE_LISTEN)
                {
                    var address = Address(buffer, offset + (v6 ? Row6.Address : Row4.Address), v6);
                    var port = Port(buffer, offset + (v6 ? Row6.Port : Row4.Port));
                    var pid = Marshal.ReadInt32(buffer, offset + (v6 ? Row6.Pid : Row4.Pid));
                    list.Add(new Listener(address, port, pid));
                }
                return v6 ? Row6.Size : Row4.Size;
            });
        }
        return list;
    }


    /// <summary>
    /// Every process's parent, from one snapshot of the system's process list (needs no access to the processes).
    /// Windows keeps only the parent's id, and gives a dead process's id to a new one: a parent that started after
    /// its child is another program that got the id later, so that link is left out.
    /// </summary>
    internal static Dictionary<int, int> ParentIds() => RealParents(Running());

    /// <summary>A running process, the id its parent had, and when it started (a Windows file time).</summary>
    internal readonly record struct Started(int Pid, int ParentPid, long StartTime);

    /// <summary>
    /// Each process's parent, without the links to a process that started after its "child". Start times are clock
    /// times: a program started just before the PC's clock is set back loses its link, and its ports with it.
    /// </summary>
    internal static Dictionary<int, int> RealParents(IReadOnlyCollection<Started> running)
    {
        var started = new Dictionary<int, long>();
        foreach (var process in running)
        {
            started[process.Pid] = process.StartTime;
        }
        var parents = new Dictionary<int, int>();
        foreach (var process in running)
        {
            // A parent that is gone keeps its id here, as before: nothing running answers to it.
            if (!started.TryGetValue(process.ParentPid, out var parentStarted) || parentStarted <= process.StartTime)
            {
                parents[process.Pid] = process.ParentPid;
            }
        }
        return parents;
    }

    /// <summary>Every running process, read in one call.</summary>
    private static List<Started> Running()
    {
        var running = new List<Started>();
        var size = ProcessListStartSize;
        for (var attempt = 0; attempt < ProcessListAttempts; attempt++)
        {
            var buffer = Marshal.AllocHGlobal(size);
            try
            {
                var status = NtQuerySystemInformation(SystemProcessInformation, buffer, size, out var needed);
                if (status == STATUS_INFO_LENGTH_MISMATCH)
                {
                    size = Math.Max(needed, size) + ProcessListSlack; // processes started between the two calls
                    continue;
                }
                if (status == 0)
                {
                    ReadProcessList(buffer, running);
                }
                return running;
            }
            finally
            {
                Marshal.FreeHGlobal(buffer);
            }
        }
        return running;
    }

    /// <summary>Walks SYSTEM_PROCESS_INFORMATION entries: each one says how far the next one is, the last says 0.</summary>
    private static void ReadProcessList(IntPtr buffer, List<Started> running)
    {
        for (var offset = 0; ;)
        {
            var pid = (int)Marshal.ReadIntPtr(buffer, offset + ProcessInfo.Pid);
            var parent = (int)Marshal.ReadIntPtr(buffer, offset + ProcessInfo.ParentPid);
            running.Add(new Started(pid, parent, Marshal.ReadInt64(buffer, offset + ProcessInfo.StartTime)));
            var next = Marshal.ReadInt32(buffer, offset + ProcessInfo.NextEntry);
            if (next == 0)
            {
                return;
            }
            offset += next;
        }
    }

    private delegate int RowReader(IntPtr buffer, int offset);

    /// <summary>Reads an "owner PID" TCP table: a count, then fixed-size rows.</summary>
    private static void ReadTcpTable(int family, RowReader read)
    {
        var size = 0;
        _ = GetExtendedTcpTable(IntPtr.Zero, ref size, false, family, TCP_TABLE_OWNER_PID_ALL, 0);
        if (size == 0)
        {
            return;
        }
        size += TableSlack; // the table can grow between the two calls
        var buffer = Marshal.AllocHGlobal(size);
        try
        {
            if (GetExtendedTcpTable(buffer, ref size, false, family, TCP_TABLE_OWNER_PID_ALL, 0) != 0)
            {
                return;
            }
            var count = Marshal.ReadInt32(buffer);
            var offset = CountSize;
            for (var i = 0; i < count && offset < size; i++)
            {
                offset += read(buffer, offset);
            }
        }
        finally
        {
            Marshal.FreeHGlobal(buffer);
        }
    }

    private static string Address(IntPtr buffer, int offset, bool v6)
    {
        var bytes = new byte[v6 ? IPv6Size : IPv4Size];
        Marshal.Copy(buffer + offset, bytes, 0, bytes.Length);
        var address = new IPAddress(bytes);
        return address.IsIPv4MappedToIPv6 ? address.MapToIPv4().ToString() : address.ToString();
    }

    /// <summary>A port as these tables keep it: in network byte order, in the low 16 bits.</summary>
    private static int Port(IntPtr buffer, int offset)
    {
        var raw = Marshal.ReadInt32(buffer, offset);
        return ((raw & ByteMask) << ByteBits) | ((raw >> ByteBits) & ByteMask);
    }

    // ---- Windows ----

    [DllImport("ntdll.dll")]
    private static extern uint NtQuerySystemInformation(int informationClass, IntPtr buffer, int length, out int returnLength);

    [DllImport("iphlpapi.dll")]
    private static extern uint GetExtendedTcpTable(IntPtr table, ref int size, [MarshalAs(UnmanagedType.Bool)] bool order, int family, int tableClass, uint reserved);
}
