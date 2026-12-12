using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Tests;

/// <summary>A worktree's set-up command (WorktreeSetup.cs): run in the worktree through the system's shell, to its end or until stopped.</summary>
public sealed class WorktreeSetupTests : IDisposable
{
    private readonly string _folder = Path.Combine(Path.GetTempPath(), "termilly-setup-" + Guid.NewGuid().ToString("N"));
    private readonly WorktreeSetup _setup = new(new ProcessRunner());

    public WorktreeSetupTests()
    {
        Directory.CreateDirectory(_folder);
        // What makes a folder a worktree: git's .git entry at its top.
        File.WriteAllText(Path.Combine(_folder, ".git"), "gitdir: elsewhere");
    }

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    [Fact]
    public async Task ACommandThatWorksEndsWithZeroAndRanInTheWorktree()
    {
        var result = await _setup.RunAsync(_folder, "echo ready > made.txt");
        Assert.Equal(0, result.ExitCode);
        Assert.False(result.Stopped);
        Assert.True(File.Exists(Path.Combine(_folder, "made.txt")));
    }

    [Fact]
    public async Task ACommandThatFailsSaysItsCodeAndWhatItWrote()
    {
        var result = await _setup.RunAsync(_folder, "echo no lockfile 1>&2 && exit 3");
        Assert.Equal(3, result.ExitCode);
        Assert.False(result.Stopped);
        Assert.Contains("no lockfile", result.Output);
    }

    [Fact]
    public async Task ACommandOfTwoPartsRunsBoth()
    {
        var result = await _setup.RunAsync(_folder, "echo one > one.txt && echo two > two.txt");
        Assert.Equal(0, result.ExitCode);
        Assert.True(File.Exists(Path.Combine(_folder, "one.txt")) && File.Exists(Path.Combine(_folder, "two.txt")));
    }

    [Fact]
    public async Task StopEndsACommandThatRunsOn()
    {
        var running = _setup.RunAsync(_folder, OperatingSystem.IsWindows() ? "ping -n 60 127.0.0.1" : "sleep 60");
        await Task.Delay(TimeSpan.FromMilliseconds(500));
        _setup.Stop(_folder);
        var result = await running.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.True(result.Stopped);
    }

    [Fact]
    public async Task AFolderThatIsNoWorktreeIsRefused()
    {
        var plain = Directory.CreateDirectory(Path.Combine(_folder, "plain")).FullName;
        await Assert.ThrowsAsync<IOException>(() => _setup.RunAsync(plain, "echo x"));
    }

    [Fact]
    public void OnlyTheLastLinesOfTheOutputAreKept()
    {
        var lines = string.Join('\n', Enumerable.Range(1, 40).Select(n => $"line {n}"));
        var tail = WorktreeSetup.Tail(lines + "\n\n");
        Assert.Equal(WorktreeSetup.TailLines, tail.Split('\n').Length);
        Assert.EndsWith("line 40", tail);
    }
}
