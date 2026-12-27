using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>
/// The files of a folder that aren't committed, copied into a new worktree made from the same commit: changed and new
/// ones as they are on the disk, and the deleted ones deleted there too. Ignored files stay (.worktreeinclude lists
/// those a worktree needs). Nothing in the folder itself changes.
/// </summary>
internal static class UncommittedFiles
{
    /// <summary>Every new file by itself, not a new folder as one line.</summary>
    private const string EachNewFile = "--untracked-files=all";
    /// <summary>A renamed file as the old one deleted and the new one added.</summary>
    private const string RenamesApart = "--no-renames";
    /// <summary>What a status line has before the path: two letters and a space.</summary>
    private const int PathStart = 3;
    private const char Deleted = 'D';

    /// <summary>Copies them from the repository folder <paramref name="from"/> is in to a worktree's folder, and says how many there were.</summary>
    public static int Copy(LocalGit git, string from, string worktree)
    {
        var root = git.Text(from, GitCommands.RevParse, GitCommands.Options.ShowTopLevel);
        var status = git.Whole(root, GitCommands.Status, GitCommands.Options.Porcelain, GitCommands.Options.NulTerminated, EachNewFile, RenamesApart);
        var lines = status.Split('\0', StringSplitOptions.RemoveEmptyEntries).Where(l => l.Length > PathStart).ToList();
        var gone = lines.Where(l => l[..PathStart].Contains(Deleted) && !File.Exists(Path.Combine(root, l[PathStart..]))).Select(l => l[PathStart..]).ToList();
        // The deleted ones first: a folder may be where a file was, or a file where a folder was.
        foreach (var path in gone)
        {
            DeleteFrom(worktree, path);
        }
        // Not a repository inside this one (a submodule): its files are its own to commit.
        var changed = lines.Select(l => l[PathStart..]).Where(path => File.Exists(Path.Combine(root, path))).ToList();
        foreach (var path in changed)
        {
            var target = Path.Combine(worktree, path);
            Directory.CreateDirectory(Path.GetDirectoryName(target)!);
            File.Copy(Path.Combine(root, path), target, overwrite: true);
        }
        return gone.Count + changed.Count;
    }

    /// <summary>Deletes a file from a worktree, with the folders that leaves empty, as git does.</summary>
    private static void DeleteFrom(string worktree, string path)
    {
        var target = Path.Combine(worktree, path);
        if (!File.Exists(target))
        {
            return;
        }
        File.Delete(target);
        for (var folder = Path.GetDirectoryName(path); !string.IsNullOrEmpty(folder); folder = Path.GetDirectoryName(folder))
        {
            var full = Path.Combine(worktree, folder);
            if (Directory.EnumerateFileSystemEntries(full).Any())
            {
                return;
            }
            Directory.Delete(full);
        }
    }
}
