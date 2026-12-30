using System.Collections.Concurrent;
using System.IO;
using System.Text.RegularExpressions;
using Termilly.Desktop.Services;
using Termilly.Shared;

namespace Termilly.Desktop;

/// <summary>
/// The file an agent means by a name alone (MEMORY.md) or the end of a path (css/app.css): one git lists anywhere in
/// the folders it works in, else one of the notes Claude Code keeps for them. The files of a folder are listed once for
/// a while, since a chat asks about many names at once.
/// </summary>
/// <param name="claudeProjects">Claude Code's projects folder.</param>
internal sealed partial class NamedFiles(LocalGit git, TimeProvider clock, string claudeProjects)
{
    private const int MaxListBytes = 16 << 20;
    /// <summary>The folder of Claude Code's notes in a project's folder.</summary>
    private const string Memory = "memory";
    private const char GitSeparator = '/';
    private static readonly TimeSpan ListedFor = TimeSpan.FromSeconds(5);

    /// <summary>A folder's files (paths in it, as git writes them) by their name, and when they were listed.</summary>
    private sealed record Listing(DateTimeOffset At, Lazy<ILookup<string, string>> Files);

    private readonly ConcurrentDictionary<string, Listing> _listings = new(ChangePaths.Comparer);

    /// <summary>Claude Code names a project's folder after its path, with a "-" for all but letters and digits.</summary>
    [GeneratedRegex("[^a-zA-Z0-9]")]
    private static partial Regex NotInProjectName();

    /// <summary>The file, or nothing found; of several, the one nearest to the folder.</summary>
    public ResolvedPath? Find(string text, params string?[] folders)
    {
        var (name, line) = ChangePaths.Clean(text);
        name = name.Replace(ChangePaths.Separator, GitSeparator);
        if (name.Length == 0 || Path.IsPathRooted(name) || name[0] is '~' or '.' && name.Contains(GitSeparator))
        {
            return null;
        }
        var places = folders.OfType<string>().Where(Directory.Exists).Select(ChangePaths.TrimFolder).Distinct(ChangePaths.Comparer).ToList();
        var found = places.Select(folder => InFolder(folder, name)).Concat(places.Select(folder => InMemory(folder, name))).FirstOrDefault(p => p is not null);
        return found is null ? null : new(found, line, null);
    }

    private string? InFolder(string folder, string name) =>
        FilesOf(folder)[name[(name.LastIndexOf(GitSeparator) + 1)..]]
            .Where(p => (GitSeparator + p).EndsWith(GitSeparator + name, ChangePaths.Comparison))
            .OrderBy(p => p.Count(c => c == GitSeparator)).ThenBy(p => p, StringComparer.Ordinal)
            .Select(p => Path.Combine(folder, p.Replace(GitSeparator, ChangePaths.Separator)))
            .FirstOrDefault(File.Exists);

    private string? InMemory(string folder, string name)
    {
        var path = Path.Combine(claudeProjects, NotInProjectName().Replace(folder, "-"), Memory, name.Replace(GitSeparator, ChangePaths.Separator));
        return File.Exists(path) ? path : null;
    }

    private ILookup<string, string> FilesOf(string folder)
    {
        var now = clock.GetUtcNow();
        return _listings.AddOrUpdate(folder, _ => List(folder, now), (_, had) => now - had.At < ListedFor ? had : List(folder, now)).Files.Value;
    }

    /// <summary>What git lists in a folder: nothing outside a repository, and no ignored files.</summary>
    private Listing List(string folder, DateTimeOffset now) => new(now, new(() =>
    {
        var output = git.Raw(folder, MaxListBytes, GitCommands.ListFiles, GitCommands.Cached, GitCommands.OtherFiles, GitCommands.ExcludeIgnored, GitCommands.Options.NulTerminated);
        return System.Text.Encoding.UTF8.GetString(output ?? []).Split('\0', StringSplitOptions.RemoveEmptyEntries)
            .ToLookup(p => p[(p.LastIndexOf(GitSeparator) + 1)..], ChangePaths.Comparer);
    }));
}
