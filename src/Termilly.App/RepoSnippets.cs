using System.IO;
using System.Text;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;
using YamlDotNet.Serialization;

namespace Termilly.Desktop;

/// <summary>
/// A repository's snippets and tasks: those it keeps in .termilly/snippets.yml (shared through git, or kept out of it
/// with .git/info/exclude), those its .termilly.yml shares, and its VS Code tasks (.vscode/tasks.json and its
/// *.code-workspace files). The repository is the folder with
/// .git (a folder, or a worktree's file) at or above the one asked about.
/// </summary>
internal static class RepoSnippets
{
    /// <summary>The repository's own folder for Termilly's files, hidden on Windows (dot folders are hidden elsewhere).</summary>
    public const string Folder = ".termilly";
    public const string FileName = "snippets.yml";
    /// <summary>A file bigger than this isn't read (a snippets or tasks file is a few KB).</summary>
    private const int MaxBytes = 512 * 1024;
    /// <summary>How far up from a folder its repository is looked for.</summary>
    private const int MaxDepth = 64;
    private const string GitName = ".git";
    /// <summary>A worktree's .git is a file: "gitdir: path"; its exclude file is in the main repository's (commondir).</summary>
    private const string GitDirPrefix = "gitdir:";
    private const string CommonDirFile = "commondir";
    /// <summary>The line in .git/info/exclude that keeps the folder out of git.</summary>
    private const string ExcludeLine = "/" + Folder + "/";
    private const string Header = "# Snippets for this repository, shown by Termilly's snippets button. {{name}} asks for a value when it runs;\n# kind: prompt makes one a prompt for an agent, and fill: true fills in what Termilly knows ({{repo}}, {{branch}}).\n";

    public static string SnippetsPath(string root) => Path.Combine(root, Folder, FileName);
    public static string TasksPath(string root) => Path.Combine(root, VsCodeTasks.Folder, VsCodeTasks.FileName);

    /// <summary>The repository a folder is in: the nearest folder at or above it with .git; null when there's none.</summary>
    public static string? RootOf(string folder)
    {
        if (string.IsNullOrWhiteSpace(folder) || !Directory.Exists(folder))
        {
            return null;
        }
        var dir = new DirectoryInfo(Path.GetFullPath(folder));
        for (var depth = 0; dir is not null && depth < MaxDepth; depth++, dir = dir.Parent)
        {
            var git = Path.Combine(dir.FullName, GitName);
            if (Directory.Exists(git) || File.Exists(git))
            {
                return dir.FullName;
            }
        }
        return null;
    }

    /// <summary>
    /// The snippets and tasks of the repository <paramref name="folder"/> is in. A worktree without a snippets.yml or
    /// tasks.json of its own gets its main checkout's: kept out of git, they never reach a new worktree.
    /// </summary>
    public static ToPage.RepoSnippetsFound Read(string? requestId, string folder)
    {
        var root = RootOf(folder);
        if (root is null)
        {
            return new(requestId, null, [], [], [], [], OnlyMe: false, []);
        }
        var warnings = new List<string>();
        var snippetsRoot = CheckoutWith(root, SnippetsPath);
        var snippets = Text(SnippetsPath(snippetsRoot), warnings) is { } own ? WorkspaceLayout.SnippetsOf(own, warnings) : [];
        // The layout file in the repository's folder only: what's read is the repository's, the same for every folder in it.
        var shared = Text(Path.Combine(root, WorkspaceLayout.FileName), warnings) is { } layout ? WorkspaceLayout.SnippetsOf(layout, warnings) : [];
        // The main checkout's tasks too run in this one: their folder variables are filled with it.
        var tasksRoot = CheckoutWith(root, TasksPath);
        var (tasks, inputs) = Text(TasksPath(tasksRoot), warnings) is { } json ? VsCodeTasks.Parse(json, root, warnings) : ([], []);
        var (more, moreInputs) = WorkspaceTasks(root, warnings);
        return new(requestId, root, snippets, shared, [.. tasks, .. more], [.. inputs, .. moreInputs], IsOnlyMe(root), warnings,
            snippetsRoot, tasksRoot);
    }

    /// <summary>The checkout one of the files is read from: the main one when only it has the file, else this one.</summary>
    private static string CheckoutWith(string root, Func<string, string> pathIn) =>
        !File.Exists(pathIn(root)) && TryMainRootOf(root) is { } main && File.Exists(pathIn(main)) ? main : root;

    /// <summary>The tasks of the workspace files in the repository's folder, file by file.</summary>
    private static (List<RepoTask> Tasks, List<TaskInput> Inputs) WorkspaceTasks(string root, List<string> warnings)
    {
        var (tasks, inputs) = (new List<RepoTask>(), new List<TaskInput>());
        foreach (var file in VsCodeWorkspace.FilesIn(root, warnings))
        {
            if (Text(file, warnings) is { } json)
            {
                var (more, moreInputs) = VsCodeWorkspace.Parse(json, file, warnings);
                tasks.AddRange(more);
                inputs.AddRange(moreInputs);
            }
        }
        return (tasks, inputs);
    }

    /// <summary>
    /// Writes a repository's snippets to .termilly/snippets.yml (the folder hidden on Windows), and keeps the folder
    /// in or out of git; with no snippets left the file goes, and the folder too when nothing else is in it. A worktree's
    /// own file stays, empty, while the main checkout's would show instead. The root is the one they were read from
    /// (SnippetsRoot), not looked for again: a file come or gone since would send one checkout's list over another's.
    /// </summary>
    public static void Write(string root, IReadOnlyList<RepoSnippet> snippets, bool onlyMe)
    {
        RequireRoot(root);
        var path = SnippetsPath(root);
        var folder = Path.GetDirectoryName(path)!;
        if (snippets.Count == 0 && !HidesMain(root, path))
        {
            File.Delete(path);
            if (Directory.Exists(folder) && !Directory.EnumerateFileSystemEntries(folder).Any())
            {
                Directory.Delete(folder);
            }
        }
        else
        {
            AppPaths.WriteAtomically(path, ToYaml(snippets));
            Hide(folder);
        }
        SetOnlyMe(root, onlyMe);
    }

    /// <summary>Whether a worktree's own snippets file is all that keeps its main checkout's from showing.</summary>
    private static bool HidesMain(string root, string path) =>
        File.Exists(path) && TryMainRootOf(root) is { } main && SnippetsPath(main) is var mains
        && !ChangePaths.Comparer.Equals(mains, path) && File.Exists(mains);

    /// <summary>The file's text: name and command first, a description, enter only when it's false, a prompt's kind and fill when set.</summary>
    public static string ToYaml(IReadOnlyList<RepoSnippet> snippets)
    {
        var list = snippets.Select(s =>
        {
            var entry = new Dictionary<string, object> { [WorkspaceLayout.Keys.Name] = s.Name, [WorkspaceLayout.Keys.Command] = s.Command };
            if (!string.IsNullOrWhiteSpace(s.Description))
            {
                entry[WorkspaceLayout.Keys.Description] = s.Description;
            }
            if (s.Enter == false)
            {
                entry[WorkspaceLayout.Keys.Enter] = false;
            }
            if (s.Kind is { } kind && kind != SettingValues.SnippetKind.Default)
            {
                entry[WorkspaceLayout.Keys.Kind] = kind;
            }
            if (s.Fill is { } fill)
            {
                entry[WorkspaceLayout.Keys.Fill] = fill;
            }
            return entry;
        }).ToList();
        return Header + new SerializerBuilder().Build().Serialize(new Dictionary<string, object> { [WorkspaceLayout.Keys.Snippets] = list });
    }

    /// <summary>Whether the repository keeps .termilly/ out of git (its line in .git/info/exclude).</summary>
    public static bool IsOnlyMe(string root) =>
        ExcludeFile(root) is { } file && File.Exists(file) && ReadLines(file).Any(l => l.Trim() == ExcludeLine);

    private static void SetOnlyMe(string root, bool onlyMe)
    {
        if (IsOnlyMe(root) == onlyMe || ExcludeFile(root) is not { } file)
        {
            return;
        }
        // Without the file's last line break, which would come back as an empty line each time.
        var text = File.Exists(file) ? File.ReadAllText(file).TrimEnd('\r', '\n') : "";
        var lines = text.Length == 0 ? [] : text.Split('\n').Select(l => l.TrimEnd('\r')).ToList();
        if (onlyMe)
        {
            lines.Add(ExcludeLine);
        }
        else
        {
            lines.RemoveAll(l => l.Trim() == ExcludeLine);
        }
        AppPaths.WriteAtomically(file, string.Join('\n', lines) + "\n");
    }

    /// <summary>The repository's info/exclude: in .git, or for a worktree in the main repository's git folder.</summary>
    private static string? ExcludeFile(string root)
    {
        var git = Path.Combine(root, GitName);
        var dir = Directory.Exists(git) ? git : File.Exists(git) ? WorktreeGitDir(root, git) : null;
        return dir is null ? null : Path.Combine(dir, "info", "exclude");
    }

    /// <summary>
    /// The main checkout of the repository a folder is in: for a worktree, the folder of the repository it was made
    /// from (its git folder's parent); else the folder's own repository. Null when it's in none.
    /// </summary>
    public static string? MainRootOf(string folder)
    {
        if (RootOf(folder) is not { } root)
        {
            return null;
        }
        var git = Path.Combine(root, GitName);
        var common = File.Exists(git) ? WorktreeGitDir(root, git) : null;
        return common is not null && Path.GetFileName(Path.TrimEndingDirectorySeparator(common)) == GitName && Path.GetDirectoryName(Path.TrimEndingDirectorySeparator(common)) is { } main && Directory.Exists(main)
            ? main
            : root;
    }

    /// <summary>The main checkout's folder (see MainRootOf); null when there's none or its git file can't be followed.</summary>
    public static string? TryMainRootOf(string folder)
    {
        try
        {
            return MainRootOf(folder);
        }
        catch (Exception e) when (Storage.IsFileError(e) || e is ArgumentException)
        {
            // A .git file pointing at a path that isn't one, or one not ours to read: the folder is on its own.
            return null;
        }
    }

    private static string? WorktreeGitDir(string root, string gitFile)
    {
        var line = ReadLines(gitFile).FirstOrDefault(l => l.StartsWith(GitDirPrefix, StringComparison.Ordinal));
        if (line is null)
        {
            return null;
        }
        var dir = Path.GetFullPath(Path.Combine(root, line[GitDirPrefix.Length..].Trim()));
        var common = Path.Combine(dir, CommonDirFile);
        return File.Exists(common) ? Path.GetFullPath(Path.Combine(dir, File.ReadAllText(common).Trim())) : dir;
    }

    private static IEnumerable<string> ReadLines(string file) => File.ReadAllText(file).Split('\n').Select(l => l.TrimEnd('\r'));

    /// <summary>Throws unless the folder is a repository's own (its top, with .git): only there are Termilly's files written.</summary>
    public static void RequireRoot(string root)
    {
        if (RootOf(root) is not { } found || !ChangePaths.Comparer.Equals(found, Path.TrimEndingDirectorySeparator(Path.GetFullPath(root))))
        {
            throw new IOException("That folder isn't a git repository.");
        }
    }

    /// <summary>Windows shows dot folders; this one is hidden, as it is in Finder and file managers.</summary>
    public static void Hide(string folder)
    {
        if (OperatingSystem.IsWindows())
        {
            var info = new DirectoryInfo(folder);
            info.Attributes |= FileAttributes.Hidden;
        }
    }

    /// <summary>A file's text; null when it isn't there or is too big (said in the warnings), or can't be read.</summary>
    private static string? Text(string path, List<string> warnings)
    {
        try
        {
            var info = new FileInfo(path);
            if (!info.Exists)
            {
                return null;
            }
            if (info.Length > MaxBytes)
            {
                warnings.Add($"{info.Name} is too big to read.");
                return null;
            }
            return File.ReadAllText(path, Encoding.UTF8);
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            warnings.Add(e.Message);
            return null;
        }
    }
}
