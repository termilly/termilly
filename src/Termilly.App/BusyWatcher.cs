using System.Collections.Concurrent;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>A process in a snapshot: its id, its parent's id and its executable's file name.</summary>
internal readonly record struct ProcessEntry(int Id, int ParentId, string Exe);

/// <summary>When a process started, or null when it can't be read (it ended, or isn't ours to read).</summary>
internal interface IProcessStarts
{
    DateTimeOffset? StartOf(int pid);
}

/// <summary>
/// Start times from the system. Windows keeps a dead parent's id in its children, and gives that id to a new process
/// later: a process older than its "parent" isn't its child. (Linux and macOS hand orphans to another parent.)
/// </summary>
internal sealed class ProcessStarts : IProcessStarts
{
    public DateTimeOffset? StartOf(int pid)
    {
        try
        {
            using var process = System.Diagnostics.Process.GetProcessById(pid);
            return new DateTimeOffset(process.StartTime);
        }
        catch (Exception e) when (e is ArgumentException or InvalidOperationException or Win32Exception or NotSupportedException)
        {
            return null;
        }
    }
}

/// <summary>What a terminal is running: a command, or an interactive program waiting on the user (ssh, vim).</summary>
internal readonly record struct ChildProgram(string Name, bool Interactive);

/// <summary>
/// Notices when a terminal is running a command: its shell has a child process (Start-Process -Wait, npm install,
/// a build). Four times a second (and just after Enter) it takes one process snapshot for all terminals and reports
/// changes. Interactive
/// programs (ssh, vim, a nested shell's prompt, Claude Code, which reports its own progress) don't count, or
/// the spinner would never stop.
/// </summary>
internal sealed class BusyWatcher : IDisposable
{
    /// <summary>Console hosts the pseudo console starts, and WSL's host for a distribution; never commands.</summary>
    private static readonly HashSet<string> ConsoleHosts = new(StringComparer.OrdinalIgnoreCase) { "conhost.exe", "OpenConsole.exe", "wslhost.exe" };

    /// <summary>Shells: waiting at their own prompt isn't busy, but a command they run is.</summary>
    private static readonly string[] WindowsShells = ["cmd.exe", "powershell.exe", "pwsh.exe", "bash.exe", "sh.exe"];
    private static readonly string[] UnixShells = ["bash", "sh", "dash", "zsh", "fish", "ksh", "mksh", "tcsh", "csh", "nu", Pwsh, "xonsh"];
    private static readonly HashSet<string> Shells = OperatingSystem.IsWindows()
        ? new(WindowsShells, StringComparer.OrdinalIgnoreCase)
        : new(UnixShells, StringComparer.Ordinal);

    /// <summary>PowerShell off Windows: it gets Termilly's integration too, and marks its own commands.</summary>
    private const string Pwsh = "pwsh";
    /// <summary>A look soon after Enter was typed.</summary>
    private static readonly TimeSpan NudgeDelay = TimeSpan.FromMilliseconds(150);
    /// <summary>About how many processes a system runs: a snapshot's list starts this big.</summary>
    private const int TypicalProcesses = 512;
    /// <summary>Linux's process folders, and each one's status file.</summary>
    private const string ProcFolder = "/proc";
    private const string StatFile = "stat";
    /// <summary>What follows a process's name in its stat file is split into its state, its parent's id and the rest.</summary>
    private const int StatParts = 3;

    /// <summary>Interactive programs, ignored with everything they start: they wait for the user, not the other way round.</summary>
    private static readonly string[] WindowsInteractive = [
        "ssh.exe", "mosh-client.exe", "telnet.exe", "plink.exe", "vim.exe", "nvim.exe", "vi.exe", "nano.exe",
        "less.exe", "more.com", "man.exe", "htop.exe", "wsl.exe", .. AgentDefinitions.All.Select(a => a.Id + AgentLookup.WindowsExe),
    ];
    private static readonly string[] UnixInteractive = [
        "ssh", "mosh-client", "telnet", "vim", "nvim", "vi", "nano", "micro", "emacs", "less", "more", "man",
        "htop", "btop", "top", "mc", "tmux", "screen", .. AgentDefinitions.All.Select(a => a.Id),
    ];
    private static readonly HashSet<string> Interactive = OperatingSystem.IsWindows()
        ? new(WindowsInteractive, StringComparer.OrdinalIgnoreCase)
        : new(UnixInteractive, StringComparer.Ordinal);

    private readonly Func<IReadOnlyDictionary<string, int>> _roots;
    private readonly Action<string, ChildProgram?> _changed;
    private readonly IProcessStarts? _starts;
    private readonly Timer _timer;
    private readonly Dictionary<string, ChildProgram?> _reported = new();
    private readonly Dictionary<string, ChildProgram?> _pending = new();
    /// <summary>
    /// Terminals whose state goes out again, though it didn't change, each with the number of its request: a look
    /// answers only the requests made before it began, so what it read of the terminal is from after the request.
    /// </summary>
    private readonly ConcurrentDictionary<string, long> _resend = new();
    private long _requests;
    private int _ticking;

    /// <param name="roots">The terminals to watch: id → the pseudo console's root process id.</param>
    /// <param name="changed">Called (on a pool thread) with a terminal's id and what it runs, or null when it went back to its prompt.</param>
    /// <param name="starts">When processes started (Windows, where a dead parent's id comes back); null: not checked.</param>
    public BusyWatcher(Func<IReadOnlyDictionary<string, int>> roots, Action<string, ChildProgram?> changed, IProcessStarts? starts = null)
    {
        _roots = roots;
        _changed = changed;
        _starts = starts;
        _timer = new Timer(_ => Tick(), null, Interval, Interval);
    }

    /// <summary>How often to look; with the two-look rule a command shows as busy within about half a second.</summary>
    private static readonly TimeSpan Interval = TimeSpan.FromMilliseconds(250);

    /// <summary>A key that may start a command (Enter) was typed: look shortly, then keep the usual rhythm.</summary>
    public void Nudge()
    {
        try
        {
            _timer.Change(NudgeDelay, Interval);
        }
        catch (ObjectDisposedException)
        {
            // Turned off (Settings) or closing: nothing to look at.
        }
    }

    /// <summary>
    /// The page opened the terminal: what it runs goes out again shortly. One started before the page was up (an early
    /// agent's shell) was reported when the page didn't know it yet, and isn't again till it changes.
    /// </summary>
    public void Resend(string id)
    {
        _resend[id] = Interlocked.Increment(ref _requests);
        Nudge();
    }

    /// <summary>
    /// Sends again what the asked-for terminals run, after this look; one at its prompt needs nothing, the page assumes
    /// that. One whose state is changing (a new state waits for its second look, as when its shell was replaced) waits
    /// for the next look, so what goes out is never the state it's leaving.
    /// </summary>
    /// <param name="before">The last request made before this look began.</param>
    /// <param name="roots">The terminals there are: a request for one that closed is dropped.</param>
    private void ResendAsked(long before, IReadOnlyDictionary<string, int> roots)
    {
        foreach (var (id, request) in _resend)
        {
            if (request > before || (_pending.ContainsKey(id) && roots.ContainsKey(id)))
            {
                continue;
            }
            if (_resend.TryRemove(new KeyValuePair<string, long>(id, request)) && _reported.GetValueOrDefault(id) is { } known)
            {
                _changed(id, known);
            }
        }
    }

    /// <summary>
    /// Forgets the terminals that closed, one that closed before its first state was confirmed (only pending) too.
    /// </summary>
    private void ForgetClosed(IReadOnlyDictionary<string, int> roots)
    {
        foreach (var gone in _reported.Keys.Union(_pending.Keys).Except(roots.Keys).ToList())
        {
            _reported.Remove(gone);
            _pending.Remove(gone);
        }
    }

    /// <summary>Whether a state or a request is still waiting for a look (tests: nothing is left behind for good).</summary>
    internal bool Waiting
    {
        get
        {
            // Read between looks, holding the look off meanwhile: _pending is the look's own.
            if (Interlocked.CompareExchange(ref _ticking, 1, 0) == 1)
            {
                return true;
            }
            try
            {
                return !_resend.IsEmpty || _pending.Count > 0;
            }
            finally
            {
                Volatile.Write(ref _ticking, 0);
            }
        }
    }

    public void Dispose() => _timer.Dispose();

    /// <summary>
    /// The program the root process is busy with, or null. The root itself never counts: it is the shell, or the
    /// profile's own command (an ssh profile is ssh).
    /// </summary>
    /// <param name="starts">When processes started, to tell a real child from a dead parent's (null: don't check).</param>
    public static string? BusyChild(IReadOnlyList<ProcessEntry> all, int rootPid, IProcessStarts? starts = null) =>
        Running(all, rootPid, starts) is { Interactive: false } busy ? busy.Name : null;

    /// <summary>
    /// What the root process runs: a command (busy), else an interactive program (which, with everything it starts,
    /// isn't busy: it waits for the user), else null. Shell integration needs the interactive one, so `ssh host`
    /// doesn't show as a command running for as long as the session lasts.
    /// </summary>
    /// <param name="starts">When processes started, to tell a real child from a dead parent's (null: don't check).</param>
    public static ChildProgram? Running(IReadOnlyList<ProcessEntry> all, int rootPid, IProcessStarts? starts = null) =>
        Running(new ProcessTree(all, starts), rootPid);

    private sealed class ProcessTree(IReadOnlyList<ProcessEntry> all, IProcessStarts? starts)
    {
        public ILookup<int, ProcessEntry> Children { get; } = all.ToLookup(p => p.ParentId);
        private readonly Dictionary<int, ProcessEntry> _byId = Index(all);

        private static Dictionary<int, ProcessEntry> Index(IReadOnlyList<ProcessEntry> entries)
        {
            var index = new Dictionary<int, ProcessEntry>(entries.Count);
            foreach (var entry in entries)
            {
                index.TryAdd(entry.Id, entry);
            }
            return index;
        }
        // Each start is read once a look: a shell's own is asked for each of its children.
        private readonly Dictionary<int, DateTimeOffset?> _known = new();
        private DateTimeOffset? StartOf(int pid) => _known.TryGetValue(pid, out var at) ? at : _known[pid] = starts!.StartOf(pid);
        public IEnumerable<ProcessEntry> ChildrenOf(int parent) => Children[parent].Where(c => starts is null || IsChild(StartOf, c.Id, parent));
        public ProcessEntry ById(int pid) => _byId.GetValueOrDefault(pid);
    }

    private static ChildProgram? Running(ProcessTree tree, int rootPid)
    {
        var stack = new Stack<ProcessEntry>(tree.ChildrenOf(rootPid).Where(p => p.Id != rootPid));
        var seen = new HashSet<int> { rootPid };
        // A copy of the terminal's own program is part of it, not something it runs: wsl.exe starts a second wsl.exe.
        var rootExe = tree.ById(rootPid).Exe;
        ChildProgram? interactive = null;
        while (stack.Count > 0)
        {
            var process = stack.Pop();
            if (!seen.Add(process.Id) || ConsoleHosts.Contains(process.Exe))
            {
                continue;
            }
            if (Interactive.Contains(process.Exe) && !string.Equals(process.Exe, rootExe, StringComparison.OrdinalIgnoreCase))
            {
                interactive ??= new ChildProgram(process.Exe, Interactive: true);
                continue;
            }
            if (!Shells.Contains(process.Exe) && !string.Equals(process.Exe, rootExe, StringComparison.OrdinalIgnoreCase))
            {
                return new ChildProgram(process.Exe, Interactive: false);
            }
            // Off Windows, a shell started from the terminal's shell (zsh typed at bash's prompt) waits at its own
            // prompt for the user until it runs something; the outer shell's marks would otherwise show it as a command
            // running. Not pwsh: it gets Termilly's integration there too, and marks its own commands.
            if (!OperatingSystem.IsWindows() && Shells.Contains(process.Exe) && process.Exe != Pwsh &&
                !string.Equals(process.Exe, rootExe, StringComparison.Ordinal) && !tree.ChildrenOf(process.Id).Any())
            {
                interactive ??= new ChildProgram(process.Exe, Interactive: true);
                continue;
            }
            foreach (var child in tree.ChildrenOf(process.Id))
            {
                stack.Push(child);
            }
        }
        return interactive;
    }

    /// <summary>
    /// Whether a process names this parent truly: it didn't start before it. One older than its "parent" belonged to a
    /// dead process whose id Windows gave to the parent later. A start that can't be read counts, as before.
    /// </summary>
    private static bool IsChild(Func<int, DateTimeOffset?> startOf, int child, int parent) =>
        startOf(child) is not { } born || startOf(parent) is not { } parentBorn || born >= parentBorn;

    // The agent poll can use this tick's immutable index. Busy detection itself always takes
    // a fresh snapshot, including on Enter and when a terminal asks to be checked again.
    private sealed record RecentChildren(long At, ILookup<int, ProcessEntry> Index);
    private static volatile RecentChildren? _recent;

    internal static ILookup<int, ProcessEntry> RecentProcessChildren() =>
        _recent is { } recent && Environment.TickCount64 - recent.At < Interval.TotalMilliseconds
            ? recent.Index : Snapshot().ToLookup(p => p.ParentId);

    private ProcessTree Capture()
    {
        var at = Environment.TickCount64;
        var tree = new ProcessTree(Snapshot(), _starts);
        _recent = new RecentChildren(at, tree.Children);
        return tree;
    }

    private void Tick()
    {
        // A slow snapshot must not pile up ticks.
        if (Interlocked.Exchange(ref _ticking, 1) == 1)
        {
            return;
        }
        try
        {
            var asked = Interlocked.Read(ref _requests);
            var roots = _roots();
            ForgetClosed(roots);
            if (roots.Count == 0)
            {
                ResendAsked(asked, roots);
                return;
            }
            var snapshot = Capture();
            foreach (var (id, pid) in roots)
            {
                var busy = Running(snapshot, pid);
                _reported.TryGetValue(id, out var current);
                if (busy == current)
                {
                    _pending.Remove(id);
                    continue;
                }

                // Report a new state only once it has lasted two looks, so a quick `dir` doesn't flicker.
                if (_pending.TryGetValue(id, out var waiting) && waiting == busy)
                {
                    _pending.Remove(id);
                    _reported[id] = busy;
                    _changed(id, busy);
                }
                else
                {
                    _pending[id] = busy;
                }
            }
            ResendAsked(asked, roots);
        }
        catch (Exception e) when (e is Win32Exception or InvalidOperationException or IOException)
        {
            // A failed snapshot just skips a tick.
        }
        finally
        {
            Volatile.Write(ref _ticking, 0);
        }
    }

    /// <summary>Every process on the machine, from one Toolhelp snapshot (on Linux from /proc, on macOS from sysctl).</summary>
    public static List<ProcessEntry> Snapshot()
    {
        if (OperatingSystem.IsMacOS())
        {
            return MacProcesses.Snapshot();
        }
        if (!OperatingSystem.IsWindows())
        {
            return ProcSnapshot();
        }
        var handle = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if (handle == InvalidHandle)
        {
            throw new Win32Exception();
        }
        try
        {
            var list = new List<ProcessEntry>(TypicalProcesses);
            var entry = new PROCESSENTRY32W { dwSize = (uint)Marshal.SizeOf<PROCESSENTRY32W>() };
            for (var ok = Process32FirstW(handle, ref entry); ok; ok = Process32NextW(handle, ref entry))
            {
                list.Add(new ProcessEntry((int)entry.th32ProcessID, (int)entry.th32ParentProcessID, entry.szExeFile));
            }
            return list;
        }
        finally
        {
            CloseHandle(handle);
        }
    }

    /// <summary>
    /// Every process, from /proc/&lt;pid&gt;/stat: "pid (name) state ppid …". The name is the program's (at most 15
    /// characters) and may itself hold spaces and brackets, so it ends at the last ")". Processes that end while
    /// being read are left out.
    /// </summary>
    private static List<ProcessEntry> ProcSnapshot()
    {
        var list = new List<ProcessEntry>(TypicalProcesses);
        foreach (var dir in Directory.EnumerateDirectories(ProcFolder))
        {
            var name = Path.GetFileName(dir);
            if (name.Length == 0 || !char.IsAsciiDigit(name[0]) || !int.TryParse(name, out var pid))
            {
                continue;
            }
            try
            {
                var stat = File.ReadAllText(Path.Combine(dir, StatFile));
                int open = stat.IndexOf('('), close = stat.LastIndexOf(')');
                var rest = stat[(close + 2)..].Split(' ', StatParts); // state, ppid, …
                if (open > 0 && close > open && rest.Length >= 2 && int.TryParse(rest[1], out var ppid))
                {
                    list.Add(new ProcessEntry(pid, ppid, stat[(open + 1)..close]));
                }
            }
            catch (Exception e) when (Storage.IsFileError(e) || e is ArgumentOutOfRangeException)
            {
            }
        }
        return list;
    }

    private const uint TH32CS_SNAPPROCESS = 0x2;
    private static readonly IntPtr InvalidHandle = new(-1);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct PROCESSENTRY32W
    {
        public uint dwSize;
        public uint cntUsage;
        public uint th32ProcessID;
        public IntPtr th32DefaultHeapID;
        public uint th32ModuleID;
        public uint cntThreads;
        public uint th32ParentProcessID;
        public int pcPriClassBase;
        public uint dwFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
        public string szExeFile;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint processId);

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool Process32FirstW(IntPtr snapshot, ref PROCESSENTRY32W entry);

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool Process32NextW(IntPtr snapshot, ref PROCESSENTRY32W entry);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool CloseHandle(IntPtr handle);
}
