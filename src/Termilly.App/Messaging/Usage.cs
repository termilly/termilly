namespace Termilly.Desktop.Messaging;

// The Quick bar's Usage window (js/usagewindow.js, Features/UsageMeter.cs): what this computer, Termilly and its
// terminals use while the window is open, the servers its SSH terminals are on, and ending one process.

internal static partial class FromPage
{
    /// <summary>What this computer and the terminals use now.</summary>
    internal sealed record UsageMeasure(string? RequestId = null) : IPageMessage
    {
        public static string Type => "usage:measure";
    }

    /// <summary>What the server of an SSH terminal uses now.</summary>
    internal sealed record UsageServer(string? RequestId = null, string Id = "") : IPageMessage
    {
        public static string Type => "usage:server";
    }

    /// <summary>Ends a process of a terminal and what it started; <see cref="Started"/> as it was reported, so a reused id is never ended.</summary>
    internal sealed record UsageEndProcess(string? RequestId = null, string Id = "", int Pid = 0, long Started = 0) : IPageMessage
    {
        public static string Type => "usage:endProcess";
    }
}

internal static partial class ToPage
{
    /// <summary>The computer (null where it can't be read), Termilly's own parts and each terminal.</summary>
    internal sealed record UsageMeasured(string? RequestId, ComputerUse? Computer, double AppCpu, IReadOnlyList<AppPartUse> Parts, IReadOnlyList<TerminalUse> Terminals) : IHostMessage
    {
        public static string Type => "usage:measured";
    }

    /// <summary>What a server uses; null when it couldn't be asked, or isn't Linux or macOS.</summary>
    internal sealed record UsageServerMeasured(string? RequestId, ComputerUse? Computer) : IHostMessage
    {
        public static string Type => "usage:serverMeasured";
    }

    /// <summary>How ending a process went: an error, or none.</summary>
    internal sealed record UsageProcessEnded(string? RequestId, string? Error) : IHostMessage
    {
        public static string Type => "usage:processEnded";
    }
}

/// <summary>A computer's use: the CPU in percent of all its cores, and its memory in bytes.</summary>
internal sealed record ComputerUse(double Cpu, long MemoryUsed, long MemoryTotal);

/// <summary>One of Termilly's own parts (<see cref="AppParts"/>) and its memory in bytes.</summary>
internal sealed record AppPartUse(string Part, long Memory);

/// <summary>A terminal's use: its shell and everything started from it. CPU in percent of one core.</summary>
internal sealed record TerminalUse(string Id, double Cpu, long Memory, IReadOnlyList<ProcessUse> Processes);

/// <summary>A process in a terminal. Started: when, in ms; Shell: the terminal's own program, which isn't ended from here.</summary>
internal sealed record ProcessUse(int Pid, string Name, double Cpu, long Memory, long Started, bool Shell);
