using System.Collections.Concurrent;
using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>How a worktree's set-up command ended: its exit code, the last of what it wrote, or that it was stopped.</summary>
internal sealed record SetupResult(int ExitCode, string Output, bool Stopped);

/// <summary>
/// A repository's set-up command (npm ci, dotnet restore): run in a new worktree before its agent starts, so the
/// worktree can build and run. It goes through the system's shell, as typed in a terminal, with nothing to answer.
/// </summary>
internal sealed class WorktreeSetup(IProcessRunner runner)
{
    /// <summary>An install can take long; past this it is ended.</summary>
    private static readonly TimeSpan Timeout = TimeSpan.FromMinutes(30);
    /// <summary>How many of the output's last lines the card shows.</summary>
    internal const int TailLines = 12;
    /// <summary>The exit code of a command that was stopped: it had none of its own.</summary>
    private const int NoExitCode = -1;

    private readonly ConcurrentDictionary<string, CancellationTokenSource> _running = new(StringComparer.Ordinal);

    /// <summary>
    /// Runs the command in the worktree to its end; IOException when the folder is no worktree or one runs there
    /// already. It is under way (and <see cref="Stop"/> reaches it) by the time this returns its task.
    /// </summary>
    public async Task<SetupResult> RunAsync(string folder, string command)
    {
        if (!Worktrees.IsWorktree(folder))
        {
            throw new IOException("The worktree is gone.");
        }
        using var cancel = new CancellationTokenSource();
        if (!_running.TryAdd(folder, cancel))
        {
            throw new IOException("The set-up command is running there already.");
        }
        try
        {
            var result = await runner.RunAsync(Request(folder, command), cancel.Token).ConfigureAwait(false);
            // What went wrong is on the error output; a command that only writes to the other still says something.
            return new SetupResult(result.ExitCode, Tail(result.Error.Trim().Length > 0 ? result.Error : result.Text), Stopped: false);
        }
        catch (OperationCanceledException)
        {
            return new SetupResult(NoExitCode, "", Stopped: true);
        }
        finally
        {
            _running.TryRemove(folder, out _);
        }
    }

    /// <summary>Ends the command running in a worktree, and what it started.</summary>
    public void Stop(string folder)
    {
        if (!_running.TryGetValue(folder, out var cancel))
        {
            return;
        }
        try
        {
            cancel.Cancel();
        }
        catch (ObjectDisposedException)
        {
            // It ended by itself this very moment.
        }
    }

    /// <summary>
    /// The command as the system's shell runs it: cmd on Windows (the whole line as it is, so quotes in it stay the
    /// command's own), sh elsewhere (with the login shell's PATH, where npm and dotnet are).
    /// </summary>
    internal static ProcessRequest Request(string folder, string command) => OperatingSystem.IsWindows()
        ? new ProcessRequest(SystemShell.Windows, []) { CommandLine = $"/d /s /c \"{command}\"", WorkingDirectory = folder, Timeout = Timeout }
        : new ProcessRequest(SystemShell.Unix, [SystemShell.UnixCommandOption, command])
        {
            WorkingDirectory = folder,
            Timeout = Timeout,
            Environment = new Dictionary<string, string> { [SystemVariables.Path] = LoginShellPath.Value },
        };

    /// <summary>The last lines of what a command wrote, blank ones dropped.</summary>
    internal static string Tail(string output) =>
        string.Join('\n', output.Split('\n').Select(l => l.TrimEnd()).Where(l => l.Length > 0).TakeLast(TailLines));
}
