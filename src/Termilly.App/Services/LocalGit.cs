using System.IO;

namespace Termilly.Desktop.Services;

/// <summary>
/// git in a folder on this PC, for what isn't the Git window (which has <see cref="GitRunner"/>): agent worktrees,
/// the sidebar's project status and the change preview's copies from HEAD.
/// </summary>
internal sealed class LocalGit(IProcessRunner runner)
{
    private const string Git = "git";
    private static readonly TimeSpan Timeout = TimeSpan.FromMinutes(2);
    /// <summary>A raw read (a file at HEAD) is a quick one: it gives up sooner.</summary>
    private static readonly TimeSpan RawTimeout = TimeSpan.FromSeconds(10);

    /// <summary>git's output, trimmed; IOException with git's own message when it fails.</summary>
    public string Text(string directory, params string[] args) => Run(directory, args).Text.TrimEnd();

    /// <summary>The same, refused when the output was cut off: for a list that's wrong with anything missing.</summary>
    public string Whole(string directory, params string[] args) => Run(directory, args) is { Truncated: false } result
        ? result.Text.TrimEnd()
        : throw new IOException("git wrote more than Termilly reads.");

    /// <summary>git's result as it is, for a command whose exit code is an answer (merge-tree: 1 says the merge conflicts).</summary>
    public ProcessResult Result(string directory, params string[] args) =>
        runner.Run(new ProcessRequest(Git, args) { WorkingDirectory = directory, Timeout = Timeout });

    private ProcessResult Run(string directory, string[] args)
    {
        var result = runner.Run(new ProcessRequest(Git, args) { WorkingDirectory = directory, Timeout = Timeout });
        return result.Succeeded ? result : throw new IOException(GitFailure.Reason(result) ?? $"git failed ({result.ExitCode}).");
    }

    /// <summary>
    /// git's output byte for byte (<see cref="Text"/> trims it, which would lose a file's last newline), or null when
    /// git fails, isn't there, or writes more than <paramref name="maxBytes"/>.
    /// </summary>
    public byte[]? Raw(string directory, int maxBytes, params string[] args)
    {
        try
        {
            var result = runner.Run(new ProcessRequest(Git, args) { WorkingDirectory = directory, Timeout = RawTimeout, MaxOutputBytes = maxBytes });
            return result is { Succeeded: true, Truncated: false } ? result.Output : null;
        }
        catch (IOException)
        {
            return null;
        }
    }
}
