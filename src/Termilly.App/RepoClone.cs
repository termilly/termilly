using System.Collections.Concurrent;
using System.Globalization;
using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>A repository's branches before it is cloned: the one it checks out by itself, and all of them.</summary>
internal sealed record RemoteBranches(string? Default, IReadOnlyList<string> Branches);

/// <summary>What a folder is to git: whether a repository, the branch checked out (none with a detached HEAD), its branches.</summary>
internal sealed record FolderRepo(bool IsRepo, string? Current, IReadOnlyList<string> Branches);

/// <summary>
/// A repository for a new workspace (js/newworkspacesource.js): its branches asked from its address, the clone into a
/// folder (which can be stopped), and what a folder that's there already is to git. git signs in by itself (its
/// credential helper, the user's SSH keys): nothing here asks for a password.
/// </summary>
internal sealed class RepoClone(IProcessRunner runner, LocalGit git)
{
    private const string Clone = "clone";
    /// <summary>git reports its progress only to a terminal unless asked.</summary>
    private const string Progress = "--progress";
    private const string DepthOption = "--depth";
    /// <summary>How git starts the line that says why it stopped.</summary>
    private static readonly string[] FailureMarks = ["fatal:", "error:"];
    /// <summary>Progress lines end in a carriage return, the others in a new line.</summary>
    private static readonly char[] LineEnds = ['\r', '\n'];
    private const string ListRemote = "ls-remote";
    /// <summary>ls-remote also says which branch HEAD names: "ref: refs/heads/main	HEAD".</summary>
    private const string SymbolicRefs = "--symref";
    private const string SymbolicRefMark = "ref: ";
    private const string ShortNames = "--format=%(refname:short)";
    /// <summary>git asks nothing in a terminal that isn't there: a sign-in it can't do by itself fails at once.</summary>
    private const string NoTerminalPrompt = "GIT_TERMINAL_PROMPT";
    private const string Off = "0";
    private const char OptionStart = '-';
    /// <summary>A large repository over a slow line.</summary>
    private static readonly TimeSpan CloneTimeout = TimeSpan.FromMinutes(60);
    private static readonly TimeSpan AskTimeout = TimeSpan.FromSeconds(30);
    private static readonly Dictionary<string, string> Quiet = new() { [NoTerminalPrompt] = Off };

    private readonly ConcurrentDictionary<string, CancellationTokenSource> _running = new(StringComparer.Ordinal);

    /// <summary>The branches of the repository at an address; IOException with git's reason when it can't be read.</summary>
    public RemoteBranches Branches(string url)
    {
        var address = Address(url);
        var result = runner.Run(new ProcessRequest(GitCommands.Program, [ListRemote, SymbolicRefs, GitCommands.Options.Paths, address, GitCommands.Head, GitCommands.Refs.HeadsPrefix + "*"])
        {
            WorkingDirectory = Home,
            Timeout = AskTimeout,
            Environment = Quiet,
        });
        return result.Succeeded ? Parse(result.Text) : throw new IOException(GitFailure.Reason(result) ?? $"git failed ({result.ExitCode}).");
    }

    /// <summary>ls-remote's lines: the branch HEAD names, then "sha	refs/heads/name" for each branch.</summary>
    internal static RemoteBranches Parse(string output)
    {
        string? head = null;
        var branches = new List<string>();
        foreach (var line in output.Split('\n', StringSplitOptions.RemoveEmptyEntries))
        {
            var name = line.TrimEnd('\r').Split('\t') is [var first, var second] ? (first, second) : default;
            if (name.second is null)
            {
                continue;
            }
            if (name.first.StartsWith(SymbolicRefMark, StringComparison.Ordinal) && name.second == GitCommands.Head)
            {
                head = name.first[SymbolicRefMark.Length..].Replace(GitCommands.Refs.HeadsPrefix, "", StringComparison.Ordinal);
            }
            else if (name.second.StartsWith(GitCommands.Refs.HeadsPrefix, StringComparison.Ordinal))
            {
                branches.Add(name.second[GitCommands.Refs.HeadsPrefix.Length..]);
            }
        }
        return new RemoteBranches(head, branches);
    }

    /// <summary>What a folder is to git; a folder that isn't there, or isn't a repository's, is no repository.</summary>
    public FolderRepo Folder(string folder)
    {
        if (string.IsNullOrWhiteSpace(folder) || !Directory.Exists(folder))
        {
            return new FolderRepo(false, null, []);
        }
        try
        {
            git.Text(folder, GitCommands.RevParse, GitCommands.Options.ShowTopLevel);
            var current = git.Text(folder, GitCommands.Branch, GitCommands.Options.ShowCurrent);
            var branches = git.Text(folder, GitCommands.ForEachRef, ShortNames, GitCommands.Refs.Heads).Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(b => b.Trim()).ToList();
            return new FolderRepo(true, current.Length > 0 ? current : null, branches);
        }
        catch (IOException)
        {
            return new FolderRepo(false, null, []);
        }
    }

    /// <summary>
    /// Clones the repository at an address into a folder that isn't there yet (or is empty), and gives the folder's
    /// full path. A clone that fails or is stopped leaves nothing behind. IOException says why it couldn't be cloned;
    /// OperationCanceledException when it was stopped. With a depth, only that many recent commits come; progress
    /// gets each line of git's progress as it is written.
    /// </summary>
    public async Task<string> CloneAsync(string url, string into, CloneDepth? depth = null, Action<string>? progress = null)
    {
        var address = Address(url);
        var folder = Target(into);
        var wasThere = Directory.Exists(folder);
        using var cancel = new CancellationTokenSource();
        if (!_running.TryAdd(folder, cancel))
        {
            throw new IOException("A clone into that folder is under way already.");
        }
        try
        {
            var lines = progress is null ? null : new ProgressLines(progress);
            var request = new ProcessRequest(GitCommands.Program, CloneArguments(address, folder, depth))
            {
                WorkingDirectory = Home,
                Timeout = CloneTimeout,
                Environment = Quiet,
                OnError = lines is null ? null : lines.Add,
            };
            var result = await runner.RunAsync(request, cancel.Token).ConfigureAwait(false);
            if (!result.Succeeded)
            {
                throw new IOException(CloneFailure(result) ?? $"git failed ({result.ExitCode}).");
            }
            return folder;
        }
        catch (Exception ex) when (ex is IOException or OperationCanceledException)
        {
            RemoveLeftover(folder, wasThere);
            throw;
        }
        finally
        {
            _running.TryRemove(folder, out _);
        }
    }

    /// <summary>Ends the clone into a folder, when one is under way.</summary>
    public void Stop(string into)
    {
        if (!_running.TryGetValue(Path.GetFullPath(into), out var cancel))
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
    /// Why a clone failed: git's error line, past the progress that comes first on the same output ("Cloning into",
    /// each step's count); else what GitFailure finds.
    /// </summary>
    internal static string? CloneFailure(ProcessResult result) =>
        result.Error.Split(LineEnds, StringSplitOptions.RemoveEmptyEntries).Select(l => l.Trim())
            .FirstOrDefault(l => FailureMarks.Any(mark => l.StartsWith(mark, StringComparison.Ordinal))) ?? GitFailure.Reason(result);

    /// <summary>Whether a folder is there with something in it: a clone can't go into it.</summary>
    public static bool Taken(string folder) =>
        !string.IsNullOrWhiteSpace(folder) && Path.IsPathFullyQualified(folder.Trim()) && Worktrees.HasAnything(Path.GetFullPath(folder.Trim()));

    /// <summary>git clone's words: its progress even without a terminal, and the depth when there is one.</summary>
    internal static IReadOnlyList<string> CloneArguments(string address, string folder, CloneDepth? depth) =>
        [Clone, Progress, .. depth is { } d ? new[] { DepthOption, d.Commits.ToString(CultureInfo.InvariantCulture) } : [], GitCommands.Options.Paths, address, folder];

    private static string Home => Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);

    /// <summary>An address git takes as one: not blank, and not something it would read as an option.</summary>
    private static string Address(string url)
    {
        var address = url.Trim();
        return address.Length > 0 && address[0] != OptionStart ? address : throw new IOException("Enter the repository's address.");
    }

    /// <summary>The folder a clone goes into: a full path, to a folder that isn't there or holds nothing.</summary>
    private static string Target(string into)
    {
        if (string.IsNullOrWhiteSpace(into) || !Path.IsPathFullyQualified(into.Trim()))
        {
            throw new IOException("Pick the folder to clone into.");
        }
        var folder = Path.GetFullPath(into.Trim());
        return !Directory.Exists(folder) || !Worktrees.HasAnything(folder) ? folder : throw new IOException($"{folder} is there already.");
    }

    /// <summary>
    /// What a clone that didn't finish left: the folder it made, when that is git's own half-made clone (or empty). A
    /// folder that was there before is left as it is, and so is anything that isn't a clone: it may be somebody's.
    /// </summary>
    private static void RemoveLeftover(string folder, bool wasThere)
    {
        try
        {
            if (wasThere || !Directory.Exists(folder) || (Worktrees.HasAnything(folder) && !Directory.Exists(Path.Combine(folder, GitCommands.DotGit))))
            {
                return;
            }
            // git's own files are read-only on Windows.
            foreach (var file in Directory.EnumerateFiles(folder, "*", SearchOption.AllDirectories))
            {
                File.SetAttributes(file, FileAttributes.Normal);
            }
            Directory.Delete(folder, recursive: true);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // What can't be removed stays: the next clone says the folder has files in it.
        }
    }
}
