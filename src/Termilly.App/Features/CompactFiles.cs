using System.IO;
using System.IO.Enumeration;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// The compact view's @ picker (js/compactinput.js): the files under the agent's folder whose path holds what was
/// typed after the @, best first (the name starts with it, then the name holds it, then the path; shorter first).
/// Folders that are never what's meant (.git, node_modules, build output) are skipped, and the walk stops after
/// <see cref="MostVisited"/> entries, so a home folder can't keep it busy. On an SSH terminal they're the server's,
/// found there with find over the terminal's own ssh settings.
/// </summary>
internal sealed class CompactFiles(PageChannel page, TerminalSessions terminals, IProcessRunner runner) : IMessageHandler, IDisposable
{
    /// <summary>At most this many are offered.</summary>
    public const int MostFound = 40;
    /// <summary>The walk stops after this many files and folders.</summary>
    private const int MostVisited = 50_000;

    /// <summary>Folders the picker never looks in.</summary>
    private static readonly HashSet<string> Skipped = new(StringComparer.OrdinalIgnoreCase)
    {
        ".git", ".hg", ".svn", "node_modules", "bin", "obj", "dist", "build", "out", "target", ".venv", "venv",
        "__pycache__", ".next", ".cache", ".idea", ".vs", "packages",
    };

    /// <summary>How long the server's find may take before what it found so far is the answer.</summary>
    private static readonly TimeSpan ServerTimeout = TimeSpan.FromSeconds(10);

    /// <summary>The walk running now: a newer question stops it (the user typed on).</summary>
    private CancellationTokenSource? _walking;

    public void Register(MessageRouter router) => router.On<FromPage.CompactFiles>(m =>
    {
        var cancel = new CancellationTokenSource();
        Interlocked.Exchange(ref _walking, cancel)?.Cancel();
        // Every question gets its answer (a stopped one, what it found so far), so none waits on the page for good;
        // the page uses only the answer to its latest.
        _ = Task.Run(async () =>
        {
            var (dir, text) = (m.Dir ?? "", m.Text ?? "");
            var found = SshServer.Of(m.Id is { } id ? terminals.ProfileOf(id) : null) is { } server
                ? await FindOnServerAsync(runner, server, dir, text, cancel.Token).ConfigureAwait(false)
                : Find(dir, text, cancel.Token);
            page.Post(new ToPage.CompactFilesFound(m.RequestId, found));
        });
    });

    public void Dispose() => Interlocked.Exchange(ref _walking, null)?.Cancel();

    /// <summary>
    /// The files under a folder whose relative path holds the text, best first, with / between folders; what was found
    /// so far once <see cref="MostVisited"/> entries were seen or it was stopped.
    /// </summary>
    public static IReadOnlyList<string> Find(string dir, string text, CancellationToken stop = default)
    {
        if (!Directory.Exists(dir))
        {
            return [];
        }
        var visited = 0;
        var found = new List<string>();
        var options = new EnumerationOptions { RecurseSubdirectories = true, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.ReparsePoint };
        var files = new FileSystemEnumerable<string>(dir, (ref FileSystemEntry e) => e.ToFullPath(), options)
        {
            ShouldRecursePredicate = (ref FileSystemEntry e) => !Skipped.Contains(e.FileName.ToString()) && visited < MostVisited,
            // Past the limit, or stopped, every entry comes through, so the loop below gets to end the walk.
            ShouldIncludePredicate = (ref FileSystemEntry e) => ++visited > MostVisited || stop.IsCancellationRequested || !e.IsDirectory,
        };
        try
        {
            foreach (var file in files)
            {
                if (visited > MostVisited || stop.IsCancellationRequested)
                {
                    break;
                }
                var relative = Path.GetRelativePath(dir, file).Replace('\\', '/');
                if (relative.Contains(text, StringComparison.OrdinalIgnoreCase))
                {
                    found.Add(relative);
                }
            }
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            // the folder went away mid-walk: what was found stands
        }
        return Best(found, text);
    }

    /// <summary>
    /// The same on a server: find there lists the folder's files (the skipped folders pruned, at most
    /// <see cref="MostVisited"/>); none when it can't be reached in time or the question was overtaken.
    /// </summary>
    public static async Task<IReadOnlyList<string>> FindOnServerAsync(IProcessRunner runner, SshServer server, string dir, string text, CancellationToken stop = default)
    {
        ProcessResult result;
        try
        {
            result = await runner.RunAsync(server.Running(FindCommand(dir)) with { Timeout = ServerTimeout }, stop).ConfigureAwait(false);
        }
        catch (Exception e) when (e is ProgramMissingException or ProcessTimeoutException or OperationCanceledException or IOException)
        {
            return [];
        }
        // find's exit code says little (an unreadable folder, head closing the pipe): what it listed is the answer. Each
        // name ends in a NUL (a name may hold anything else); the last piece is a name cut short, or nothing.
        var files = result.Text.Split('\0')[..^1]
            .Where(name => name.StartsWith(Here, StringComparison.Ordinal))
            .Select(name => name[Here.Length..]);
        return Best(files.Where(path => path.Contains(text, StringComparison.OrdinalIgnoreCase)), text);
    }

    /// <summary>What find prints before each path under the folder it starts in.</summary>
    private const string Here = "./";

    /// <summary>The most find may list from a server, in bytes (about <see cref="MostVisited"/> paths).</summary>
    private const int MostListed = 4 << 20;

    /// <summary>The shell command that lists a folder's files on a server (the home folder for none), in sh.</summary>
    internal static string FindCommand(string dir)
    {
        var pruned = string.Join(" -o ", Skipped.Order(StringComparer.Ordinal).Select(name => $"-name {SshGitRunner.Quote(name)}"));
        var into = dir.Length == 0 ? "cd" : $"cd {SshGitRunner.Quote(dir)}";
        return "sh -c " + SshGitRunner.Quote($"{into} && find . \\( {pruned} \\) -prune -o -type f -print0 2>/dev/null | head -c {MostListed}");
    }

    /// <summary>The best of the files found, best first.</summary>
    private static List<string> Best(IEnumerable<string> found, string text) =>
        found.OrderBy(path => Rank(path, text)).ThenBy(path => path.Length).ThenBy(path => path, StringComparer.Ordinal)
            .Take(MostFound).ToList();

    /// <summary>0 when the file's name starts with the text, 1 when its name holds it, 2 when only its folders do.</summary>
    private static int Rank(string path, string text)
    {
        var name = Path.GetFileName(path);
        return name.StartsWith(text, StringComparison.OrdinalIgnoreCase) ? 0
            : name.Contains(text, StringComparison.OrdinalIgnoreCase) ? 1
            : 2;
    }
}
