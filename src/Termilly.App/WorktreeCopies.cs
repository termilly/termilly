using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>
/// The new files in an agent's worktree that only came along when it was made (UncommittedFiles.cs): the same, byte for
/// byte, as the file at that place in the repository's folder, so nothing is lost with them. Changes to files git
/// tracks are always work: one the same as the repository's may take back what the agent committed.
/// </summary>
internal static class WorktreeCopies
{
    private const string Untracked = "--others";
    private const string NotIgnored = "--exclude-standard";
    /// <summary>What status --porcelain's line for a new file, or a folder with only new files, starts with.</summary>
    private const string NewMark = "?? ";
    /// <summary>A renamed or copied file: status -z gives the path it had after it, as an entry of its own.</summary>
    private const string RenameMarks = "RC";
    /// <summary>The two letters a status line starts with.</summary>
    private const int MarksLength = 2;
    private const char GitSeparator = '/';

    /// <summary>How many of the lines git status has for a worktree are someone's work: all but those of copies.</summary>
    public static int CountOthers(LocalGit git, string worktree, string repo) => Others(git, worktree, repo, NewFiles(git, worktree)).Count;

    /// <summary>
    /// Deletes the copies when they are all the worktree has uncommitted, so git agrees to remove it. Each is compared
    /// once more right before; with any other work there, nothing is touched.
    /// </summary>
    public static void Clear(LocalGit git, string worktree, string repo)
    {
        var files = NewFiles(git, worktree);
        if (files.Count == 0 || Others(git, worktree, repo, files).Count > 0)
        {
            return;
        }
        var compare = new FileCompare();
        foreach (var file in files.Where(f => MayBeCopy(worktree, repo, f)))
        {
            compare.DeleteIfSame(Path.Combine(worktree, file), Path.Combine(repo, file));
        }
    }

    private static List<string> NewFiles(LocalGit git, string worktree) =>
        [.. git.Text(worktree, GitCommands.ListFiles, GitCommands.Options.NulTerminated, Untracked, NotIgnored).Split('\0', StringSplitOptions.RemoveEmptyEntries)];

    private static List<string> Others(LocalGit git, string worktree, string repo, List<string> newFiles)
    {
        var compare = new FileCompare();
        return StatusLines(git, worktree).Where(line => !line.StartsWith(NewMark, StringComparison.Ordinal) || !AllCopies(line[NewMark.Length..])).ToList();

        // A folder with only new files is one line: a copy when each file in it is.
        bool AllCopies(string path)
        {
            var files = path.EndsWith(GitSeparator) ? newFiles.Where(f => f.StartsWith(path, StringComparison.Ordinal)).ToList() : [path];
            return files.Count > 0 && files.TrueForAll(f => IsCopy(compare, worktree, repo, f));
        }
    }

    private static IEnumerable<string> StatusLines(LocalGit git, string worktree)
    {
        var entries = git.Text(worktree, GitCommands.Status, GitCommands.Options.Porcelain, GitCommands.Options.NulTerminated).Split('\0', StringSplitOptions.RemoveEmptyEntries);
        for (var i = 0; i < entries.Length; i++)
        {
            yield return entries[i];
            if (entries[i].Length > MarksLength && entries[i].AsSpan(0, MarksLength).ContainsAny(RenameMarks))
            {
                i++;
            }
        }
    }

    /// <summary>Through a linked folder, on either side, both paths may be the one file there is.</summary>
    private static bool MayBeCopy(string worktree, string repo, string file) =>
        IsApart(worktree, repo) && !InLinkedFolder(worktree, file) && !InLinkedFolder(repo, file);

    private static bool IsCopy(FileCompare compare, string worktree, string repo, string file) =>
        MayBeCopy(worktree, repo, file) && compare.Same(Path.Combine(worktree, file), Path.Combine(repo, file));

    /// <summary>
    /// Whether the two are different folders, whatever links lead to them: a worktree's .git is a file that names its own
    /// place in the repository, and no other folder has the same one.
    /// </summary>
    private static bool IsApart(string worktree, string repo)
    {
        var (own, other) = (Path.Combine(worktree, GitCommands.DotGit), Path.Combine(repo, GitCommands.DotGit));
        return File.Exists(own) && (Directory.Exists(other) || (File.Exists(other) && File.ReadAllText(own) != File.ReadAllText(other)));
    }

    private static bool InLinkedFolder(string root, string file)
    {
        for (var folder = Path.GetDirectoryName(file); !string.IsNullOrEmpty(folder); folder = Path.GetDirectoryName(folder))
        {
            var path = Path.Combine(root, folder);
            if (!Directory.Exists(path) || FileCompare.IsLink(path))
            {
                return true;
            }
        }
        return false;
    }
}
