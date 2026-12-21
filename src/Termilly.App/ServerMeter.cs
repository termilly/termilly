using System.Globalization;
using System.IO;
using System.Text.RegularExpressions;
using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>What the server of an SSH terminal uses, over one ssh run: Linux's /proc, or macOS' top.</summary>
internal sealed partial class ServerMeter(IProcessRunner runner)
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(25);
    private const double Percent = 100;
    private const double UnitStep = 1024;
    private const string SizeUnits = "BKMGT";

    /// <summary>
    /// Two looks a second apart on Linux; on macOS top's second sample (its first is since the start) and the memory in
    /// all. A server that is neither prints nothing that's read.
    /// </summary>
    internal static readonly string Command = "sh -c " + SshGitRunner.Quote(
        "if [ -r /proc/stat ]; then head -n 1 /proc/stat; sleep 1; head -n 1 /proc/stat; cat /proc/meminfo; " +
        "else top -l 2 -n 0 -s 1; echo memsize: $(sysctl -n hw.memsize); fi");

    public async Task<ComputerUse?> ReadAsync(SshServer server)
    {
        try
        {
            var result = await runner.RunAsync(server.Running(Command) with { Timeout = Timeout }).ConfigureAwait(false);
            return Parse(result.Text);
        }
        catch (Exception e) when (e is ProgramMissingException or ProcessTimeoutException or IOException)
        {
            return null;
        }
    }

    internal static ComputerUse? Parse(string text) => ParseLinux(text) ?? ParseMac(text);

    private static ComputerUse? ParseLinux(string text) =>
        ProcCounters.Cpu(text) is [var before, .., var now] && ProcCounters.Memory(text) is { } memory
            ? ComputerMeter.Between(new ComputerCount(before.Busy, before.Total, 0, 0), new ComputerCount(now.Busy, now.Total, memory.Used, memory.Total))
            : null;

    private static ComputerUse? ParseMac(string text)
    {
        var idle = Idle().Matches(text).LastOrDefault();
        var used = Used().Matches(text).LastOrDefault();
        var total = MemorySize().Match(text);
        if (idle is null || used is null || !total.Success)
        {
            return null;
        }
        var unit = Math.Pow(UnitStep, SizeUnits.IndexOf(used.Groups["unit"].Value, StringComparison.Ordinal));
        return new ComputerUse(
            Math.Clamp(Percent - Number(idle.Groups["idle"].Value), 0, Percent),
            (long)(Number(used.Groups["used"].Value) * unit),
            (long)Number(total.Groups["total"].Value));
    }

    private static double Number(string text) => double.Parse(text, NumberStyles.Float, CultureInfo.InvariantCulture);

    [GeneratedRegex(@"^CPU usage:.*?(?<idle>\d+(?:\.\d+)?)% idle", RegexOptions.Multiline)]
    private static partial Regex Idle();

    [GeneratedRegex(@"^PhysMem: (?<used>\d+(?:\.\d+)?)(?<unit>[BKMGT]) used", RegexOptions.Multiline)]
    private static partial Regex Used();

    [GeneratedRegex(@"^memsize: (?<total>\d+)", RegexOptions.Multiline)]
    private static partial Regex MemorySize();
}
