using System.IO;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>
/// The agent guides a repository keeps for itself (js/guides.js): .termilly/guides/&lt;kind&gt;.md, one per
/// SettingValues.GuideKind, shared through git with the rest of the repository. Where a repository has one, its agents
/// get it in place of the computer's.
/// </summary>
internal static class RepoGuides
{
    public const string Folder = "guides";
    private const string Extension = ".md";
    /// <summary>A bigger file isn't read: a guide is a few paragraphs.</summary>
    private const int MaxBytes = 64 * 1024;

    public static string PathOf(string root, string kind) => Path.Combine(root, RepoSnippets.Folder, Folder, kind + Extension);

    /// <summary>
    /// The guides of the repository <paramref name="folder"/> is in, by kind; a file that can't be read is left out. A
    /// worktree's are its main checkout's, where Settings writes them, so they reach its agents before they're committed.
    /// </summary>
    public static ToPage.RepoGuidesFound Read(string? requestId, string folder)
    {
        var root = RepoSnippets.MainRootOf(folder);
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
                guides[kind] = File.ReadAllText(file.FullName);
            }
            catch (Exception e) when (Storage.IsFileError(e))
            {
                // Held by an editor mid-save, or not ours to read: the computer's guide is used meanwhile.
            }
        }
        return new(requestId, root, guides);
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
        RepoSnippets.RequireRoot(root);
        var path = PathOf(root, kind);
        var guides = Path.GetDirectoryName(path)!;
        var termilly = Path.GetDirectoryName(guides)!;
        if (string.IsNullOrWhiteSpace(text))
        {
            File.Delete(path);
            RemoveIfEmpty(guides);
            RemoveIfEmpty(termilly);
            return;
        }
        Directory.CreateDirectory(guides);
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
