using System.IO;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>
/// The agent guides a repository keeps for itself (js/guides.js): .termilly/guides/&lt;kind&gt;.md, one per
/// SettingValues.GuideKind, which can go to git with the rest of the repository. Where a repository has one, its agents
/// get it in place of the computer's.
/// </summary>
internal static class RepoGuides
{
    public const string Folder = "guides";
    private const string Extension = ".md";
    /// <summary>A bigger file isn't read: UTF-8 takes at most this many bytes a character.</summary>
    private const int MaxBytes = SettingValues.GuideText.MaxLength * 4;

    public static string PathOf(string root, string kind) => Path.Combine(root, RepoSnippets.Folder, Folder, kind + Extension);

    /// <summary>
    /// The guides of the repository <paramref name="folder"/> is in, by kind; a file that can't be read is left out. A
    /// worktree's are its main checkout's, where Settings writes them, so they reach its agents before they're committed.
    /// </summary>
    public static ToPage.RepoGuidesFound Read(string? requestId, string folder)
    {
        var root = MainRootOf(folder);
        var guides = new Dictionary<string, string>();
        if (root is null)
        {
            return new(requestId, null, guides);
        }
        foreach (var kind in SettingValues.GuideKind.All)
        {
            var file = new FileInfo(PathOf(root, kind));
            if (!file.Exists || file.Length > MaxBytes)
            {
                continue;
            }
            try
            {
                // Checked out with Windows line ends, a guide still counts each line end once, as Settings does.
                if (File.ReadAllText(file.FullName).Replace("\r\n", "\n", StringComparison.Ordinal) is { Length: <= SettingValues.GuideText.MaxLength } text)
                {
                    guides[kind] = text;
                }
            }
            catch (Exception e) when (Storage.IsFileError(e))
            {
                // Held by an editor mid-save, or not ours to read: the computer's guide is used meanwhile.
            }
        }
        return new(requestId, root, guides);
    }

    /// <summary>The main checkout's folder; null when there's none or its git file can't be followed (no guides then).</summary>
    private static string? MainRootOf(string folder)
    {
        try
        {
            return RepoSnippets.MainRootOf(folder);
        }
        catch (Exception e) when (Storage.IsFileError(e) || e is ArgumentException)
        {
            // A .git file pointing at a path that isn't one, or one not ours to read: the agent gets the computer's.
            return null;
        }
    }

    /// <summary>
    /// Writes one of a repository's guides; with no text the file goes, and its folders too when nothing else is in them.
    /// </summary>
    public static void Write(string root, string kind, string text)
    {
        if (!SettingValues.GuideKind.All.Contains(kind))
        {
            throw new ArgumentException($"There's no guide called {kind}.", nameof(kind));
        }
        if (text.Length > SettingValues.GuideText.MaxLength)
        {
            throw new ArgumentException($"A guide holds at most {SettingValues.GuideText.MaxLength} characters.", nameof(text));
        }
        RepoSnippets.RequireRoot(root);
        var path = PathOf(root, kind);
        var guides = Path.GetDirectoryName(path)!;
        var termilly = Path.GetDirectoryName(guides)!;
        // The repository's own folders: a link there (in a cloned repository too) could send the write anywhere.
        foreach (var entry in new[] { termilly, guides, path, path + AppPaths.TempExtension })
        {
            if (new FileInfo(entry).LinkTarget is not null)
            {
                throw new IOException($"{entry} is a link, so Termilly doesn't write the guide through it.");
            }
        }
        if (string.IsNullOrWhiteSpace(text))
        {
            File.Delete(path);
            RemoveIfEmpty(guides);
            RemoveIfEmpty(termilly);
            return;
        }
        Directory.CreateDirectory(guides);
        // A temporary file left from before may be a second name for another file (a hard link): writing it would change that one.
        File.Delete(path + AppPaths.TempExtension);
        AppPaths.WriteAtomically(path, text);
        RepoSnippets.Hide(termilly);
    }

    private static void RemoveIfEmpty(string folder)
    {
        if (Directory.Exists(folder) && !Directory.EnumerateFileSystemEntries(folder).Any())
        {
            Directory.Delete(folder);
        }
    }
}
