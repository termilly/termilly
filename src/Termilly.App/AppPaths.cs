using System.IO;
using System.Text;

namespace Termilly.Desktop;

/// <summary>The folder a terminal starts in, and whether the one asked for was missing.</summary>
internal readonly record struct ChosenFolder(string Folder, bool Missing);

internal static class AppPaths
{
    /// <summary>What a file being written is called until it's swapped in.</summary>
    private const string TempExtension = ".tmp";
    /// <summary>What a file's previous save is called, where it keeps one (<see cref="PreviousOf"/>).</summary>
    private const string PreviousExtension = ".previous";
    private const string LogsFolderName = "logs";
    private const string RecordingsFolderName = "recordings";

    /// <summary>%LOCALAPPDATA%\Termilly: settings, workspaces, session history and the WebView profile (see <see cref="DataFolder"/>).</summary>
    public static string DataDirectory => DataFolder.Path;

    /// <summary>Documents\Termilly: where logs and recordings go unless Settings say otherwise.</summary>
    public static string DocumentsFolder => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), Product.Name);

    /// <summary>Documents\Termilly\logs: terminal logs and serial console logs.</summary>
    public static string LogsFolder => Path.Combine(DocumentsFolder, LogsFolderName);

    /// <summary>Documents\Termilly\recordings.</summary>
    public static string RecordingsFolder => Path.Combine(DocumentsFolder, RecordingsFolderName);

    /// <summary>The page's files, next to the app.</summary>
    public static string WebRoot { get; } = Path.Combine(AppContext.BaseDirectory, "wwwroot");

    /// <summary>The window's and notifications' images, next to the app.</summary>
    public static string Assets { get; } = Path.Combine(AppContext.BaseDirectory, "Assets");

    /// <summary>Termilly's icon on Windows, every size it's shown at (the window, the tray), each drawn on whole pixels.</summary>
    public static string IconFile { get; } = Path.Combine(Assets, "termilly.ico");

    /// <summary>Where the main window was and whether it was maximized (WindowPlacement on Windows, MacPlacement on macOS).</summary>
    public static string WindowFile => Path.Combine(DataDirectory, "window.json");

    /// <summary>
    /// Shell integration's scripts (PowerShell's, zsh's, and those for servers), next to the app; for the background
    /// host off Windows (in the app's host/ folder), the app's.
    /// </summary>
    public static string ShellScripts { get; } = FolderNextToApp("shell");

    private static string FolderNextToApp(string name)
    {
        var own = Path.Combine(AppContext.BaseDirectory, name);
        var parent = Path.GetDirectoryName(Path.TrimEndingDirectorySeparator(AppContext.BaseDirectory));
        var app = parent is null ? own : Path.Combine(parent, name);
        return Directory.Exists(own) || !Directory.Exists(app) ? own : app;
    }

    /// <summary>A program's file name on this system: "ssh.exe" on Windows, "ssh" elsewhere.</summary>
    public static string Exe(string name) => OperatingSystem.IsWindows() ? name + AgentLookup.WindowsExe : name;

    /// <summary>A plain text file's extension.</summary>
    public const string TextExtension = ".txt";

    /// <summary>
    /// Writes to a temp file, on the disk itself, and swaps it in, so neither a crash mid-write nor a sudden stop
    /// after it (a blue screen, a power cut) leaves a truncated or zeroed file: without the flush, the swap can reach
    /// the disk before the data does.
    /// </summary>
    public static void WriteAtomically(string path, string contents) => WriteAtomically(path, Encoding.UTF8.GetBytes(contents));

    /// <inheritdoc cref="WriteAtomically(string, string)"/>
    /// <param name="path">The file.</param>
    /// <param name="contents">What it holds.</param>
    /// <param name="keepPrevious">The save it replaces stays beside it (<see cref="PreviousOf"/>), to read if this one
    /// is ever damaged anyway.</param>
    public static void WriteAtomically(string path, byte[] contents, bool keepPrevious = false)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var temp = path + TempExtension;
        using (var file = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None))
        {
            file.Write(contents);
            file.Flush(flushToDisk: true);
        }
        // Two renames rather than File.Replace: no copy (that needs room, on a disk without hard links) and no merge of
        // permissions (a share can refuse it). Stopped between them, there's only the previous save, which a read takes.
        if (keepPrevious && File.Exists(path))
        {
            File.Move(path, PreviousOf(path), overwrite: true);
        }
        File.Move(temp, path, overwrite: true);
    }

    /// <summary>Where a file written with keepPrevious keeps the save before its newest.</summary>
    public static string PreviousOf(string path) => path + PreviousExtension;

    /// <summary>Resolves a start folder (environment variables and a leading ~ allowed), or the user profile.</summary>
    public static string ResolveWorkingDirectory(string? requested)
    {
        var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        if (string.IsNullOrWhiteSpace(requested))
        {
            return home;
        }

        var path = Expand(requested);
        return Directory.Exists(path) ? path : home;
    }

    /// <summary>
    /// The folder a shell starts in: <paramref name="requested"/>, else <paramref name="fallback"/>, else the home folder.
    /// <c>Missing</c> when a folder was asked for and isn't there (deleted or renamed since).
    /// </summary>
    public static ChosenFolder StartFolder(string? requested, string? fallback)
    {
        if (string.IsNullOrWhiteSpace(requested) || Directory.Exists(Expand(requested)))
        {
            return new(ResolveWorkingDirectory(requested), false);
        }
        return new(ResolveWorkingDirectory(fallback), true);
    }

    /// <summary>A folder as typed: environment variables expanded, a leading ~ as the home folder.</summary>
    private static string Expand(string requested)
    {
        var path = Environment.ExpandEnvironmentVariables(requested.Trim());
        return path == "~" || path.StartsWith("~/", StringComparison.Ordinal) || path.StartsWith("~\\", StringComparison.Ordinal)
            ? Environment.GetFolderPath(Environment.SpecialFolder.UserProfile) + path[1..]
            : path;
    }
}
