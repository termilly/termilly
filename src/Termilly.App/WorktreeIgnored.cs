using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>
/// The ignored files in an agent's worktree that are someone's (a .env or a key made or edited there), so removing the
/// worktree would lose them: git status, and git worktree remove, leave ignored files out. Build output folders
/// (bin/, node_modules/) don't count, or no worktree a build ran in could go unasked; a file the same as the
/// repository's own (copied in by .worktreeinclude) loses nothing. A link counts, whatever it points at.
/// </summary>
internal static class WorktreeIgnored
{
    private const string Others = "--others";
    private const string StandardIgnores = "--exclude-standard";
    /// <summary>ls-files names a wholly ignored folder once, with a "/" at its end, not its files.</summary>
    private const string AsFolders = "--directory";
    private const char GitSeparator = '/';
    /// <summary>How much of two files is compared at a time.</summary>
    private const int CompareChunk = 64 * 1024;
    /// <summary>Counting stops here: the question needs to know there are files, not how many thousands.</summary>
    public const int MostCounted = 1000;

    /// <summary>Folders tools make and make again: what is in them is nobody's work.</summary>
    private static readonly HashSet<string> BuildFolders = new(StringComparer.OrdinalIgnoreCase)
    {
        "node_modules", "bin", "obj", "dist", "build", "out", "target", "coverage", "__pycache__", ".venv", "venv",
        ".next", ".nuxt", ".gradle", ".pytest_cache", ".mypy_cache", ".ruff_cache", ".turbo", ".parcel-cache", ".cache",
    };

    /// <summary>How many of the worktree's ignored files are someone's, up to <see cref="MostCounted"/>.</summary>
    public static int Count(LocalGit git, string worktree, string repo)
    {
        var buffers = new Buffers(new byte[CompareChunk], new byte[CompareChunk]);
        var listed = git.Text(worktree, GitCommands.ListFiles, Others, Worktrees.IgnoredToo, StandardIgnores, AsFolders, GitCommands.Options.NulTerminated)
            .Split('\0', StringSplitOptions.RemoveEmptyEntries);
        var folders = IgnoredFolders(listed);
        return listed.Where(p => !p.EndsWith(GitSeparator)).Concat(folders.SelectMany(f => FilesIn(worktree, f.TrimEnd(GitSeparator))))
            .Where(p => !SameFile(Path.Combine(worktree, p), Path.Combine(repo, p), buffers))
            .Take(MostCounted).Count();
    }

    /// <summary>
    /// Of the folders ls-files listed, those ignored as a whole: it also lists a folder that only holds ignored files
    /// ("sub/" beside "sub/local.json"), whose files it lists too. In order, what is under a folder comes right after it.
    /// </summary>
    private static IEnumerable<string> IgnoredFolders(string[] listed)
    {
        var sorted = listed.Order(StringComparer.Ordinal).ToArray();
        return sorted.Where((f, i) => f.EndsWith(GitSeparator) && (i + 1 == sorted.Length || !sorted[i + 1].StartsWith(f, StringComparison.Ordinal)));
    }

    /// <summary>
    /// The files under an ignored folder, relative to the worktree, leaving out build output folders. A linked folder
    /// is given as itself and not looked into: it's a link of someone's, and what it points at isn't the worktree's.
    /// </summary>
    private static IEnumerable<string> FilesIn(string worktree, string folder)
    {
        if (BuildFolders.Contains(Path.GetFileName(folder)))
        {
            yield break;
        }
        var path = Path.Combine(worktree, folder);
        var entries = IsLink(path) ? null : Entries(path);
        if (entries is null)
        {
            yield return folder;
            yield break;
        }
        foreach (var entry in entries)
        {
            var relative = folder + GitSeparator + Path.GetFileName(entry);
            var inner = Directory.Exists(entry) && !IsLink(entry) ? FilesIn(worktree, relative) : [relative];
            foreach (var file in inner)
            {
                yield return file;
            }
        }
    }

    /// <summary>A folder's files and folders; null when it can't be read, and then it counts as itself (so it's kept).</summary>
    private static string[]? Entries(string folder)
    {
        try
        {
            return Directory.GetFileSystemEntries(folder);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    private static bool IsLink(string path) => File.GetAttributes(path).HasFlag(FileAttributes.ReparsePoint);

    /// <summary>The two buffers a comparison reads into, made once for all the files.</summary>
    private sealed record Buffers(byte[] One, byte[] Other);

    /// <summary>
    /// Whether a file holds the same bytes as the other, both plain files; a link, a folder, or one missing or unreadable
    /// counts as different (so it's kept).
    /// </summary>
    private static bool SameFile(string one, string other, Buffers buffers)
    {
        try
        {
            if (IsLink(one) || IsLink(other) || !File.Exists(one))
            {
                return false;
            }
            using var a = File.OpenRead(one);
            using var b = File.OpenRead(other);
            return a.Length == b.Length && SameBytes(a, b, buffers);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    private static bool SameBytes(Stream a, Stream b, Buffers buffers)
    {
        int read;
        while ((read = a.ReadAtLeast(buffers.One, CompareChunk, throwOnEndOfStream: false)) > 0)
        {
            if (b.ReadAtLeast(buffers.Other, read, throwOnEndOfStream: false) != read
                || !buffers.One.AsSpan(0, read).SequenceEqual(buffers.Other.AsSpan(0, read)))
            {
                return false;
            }
        }
        return true;
    }
}
