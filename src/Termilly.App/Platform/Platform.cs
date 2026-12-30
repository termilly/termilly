using Microsoft.Extensions.DependencyInjection;
using Termilly.Desktop.Messaging;

namespace Termilly.Desktop.Platform;

// What the shared code needs from the system it runs on, each in its own small interface. Windows (WindowsPlatform)
// and Linux (LinuxPlatform) implement them; AddPlatform registers one object for each it implements.

/// <summary>Where the host's messages to the page go: the window's browser engine. Called from any thread.</summary>
internal interface IPageSink
{
    void Send(string json);
}

/// <summary>The window the page is shown in.</summary>
internal interface IAppWindow
{
    /// <summary>A folder handed over on the command line, opened once the page is up.</summary>
    string? StartFolder { get; }

    /// <summary>The window comes to the front (Termilly started again, a notification clicked…).</summary>
    void BringToFront();

    /// <summary>The page's title bar: minimize, maximize, close, drag, resize.</summary>
    void Act(FromPage.Window action);

    /// <summary>
    /// Closes the window, from any thread: when the page's last snapshot is in, or for an update. A close that hasn't
    /// asked for the snapshot yet still asks for it first.
    /// </summary>
    void CloseNow();

    /// <summary>The user wants to quit, whatever Close does: asks first when something is running (QuitGate).</summary>
    void Quit();

    /// <summary>How many terminals need the user, for the taskbar or dock (0: none).</summary>
    void ShowBadge(int count);

    /// <summary>The saved workspaces went to the page: a start-up screen the window draws itself moves on.</summary>
    void WorkspaceSent();

    /// <summary>The page reported in (its first terminal is on screen).</summary>
    void PageReady();

    /// <summary>A picture of the page as it is now (a JPEG, base64); null where none can be taken.</summary>
    Task<string?> CapturePageAsync();

    /// <summary>
    /// A dragged terminal's picture following the pointer, past the window too (none takes it away). Nothing where the
    /// system can't show one (Linux and macOS for now: there a terminal goes out at the window's edge).
    /// </summary>
    void ShowDragPicture(FromPage.DragPicture picture);

    /// <summary>
    /// The menus' window, still out of sight, over the whole screen <paramref name="over"/> is on (a detached window's
    /// name, else the main one). Null where the system has none (Linux and macOS for now: there a menu stays in its window).
    /// </summary>
    ScreenRoom? MakeMenuRoom(string? over);

    /// <summary>Shows the menus' window where its menus are, and nothing around them.</summary>
    void ShapeMenus(IReadOnlyList<MenuArea> areas);

    void HideMenus();

    /// <summary>What the menu bar's items can do now (macOS; nothing where the window has no menu bar).</summary>
    void ShowMenuState(FromPage.MenuState state);
}

/// <summary>The system's file dialogs. Each answers null (or nothing) when cancelled.</summary>
internal interface IFileDialogs
{
    /// <param name="over">The page's window it's over: a detached one by its name, else the main window.</param>
    Task<string?> PickFolderAsync(string title, string initial, string? over = null);

    /// <summary>Any files, to name to an agent (the Chat view's @ button); none when cancelled.</summary>
    Task<IReadOnlyList<string>> PickFilesAsync(string title, string initial, string? over = null);

    /// <summary>Where to export a workspace layout (a .termilly.yml file).</summary>
    Task<string?> PickLayoutToSaveAsync(string fileName);

    Task<string?> PickLayoutToOpenAsync();

    /// <summary>Where to save history exported as a zip (Settings › Privacy › History › Export).</summary>
    Task<string?> PickZipToSaveAsync(string fileName);

    /// <summary>Where to save a Notepad page: offering <paramref name="fileName"/>, in <paramref name="folder"/> when given.</summary>
    Task<string?> PickTextToSaveAsync(string fileName, string? folder);

    /// <summary>A text file to open in the Notepad.</summary>
    Task<string?> PickTextToOpenAsync();

    /// <summary>A Markdown file for a team run's goal (the start page's Add menu).</summary>
    Task<string?> PickMarkdownToOpenAsync();

    /// <summary>A role file to import a team member's instructions from (Settings › Teams).</summary>
    Task<string?> PickRoleToOpenAsync();

    /// <summary>Where to export a member's role file, asking before it replaces one.</summary>
    Task<string?> PickRoleToSaveAsync(string fileName, string? folder);

    /// <summary>Where to save code from an agent's reply, offering its name and folder.</summary>
    Task<string?> PickCodeToSaveAsync(string fileName, string? folder);

    /// <summary>Other terminals' colour scheme files to import (Settings › Appearance › Theme); none when cancelled.</summary>
    Task<IReadOnlyList<string>> PickSchemesToOpenAsync();

    /// <summary>A picture to show behind the terminals (Settings › Appearance › Background).</summary>
    Task<string?> PickPictureToOpenAsync();

    /// <summary>
    /// Files to upload, picked in the host's own dialog (where the page's can't tell their paths). On Windows the
    /// page's file input gives them instead, so this is never asked there.
    /// </summary>
    Task<IReadOnlyList<string>> PickFilesAsync(string title);
}

/// <summary>The file manager and the browser.</summary>
internal interface IDesktopShell
{
    void OpenFolder(string folder);

    /// <summary>Shows a file in the file manager, selected where the file manager can.</summary>
    void RevealFile(string file);

    /// <summary>Opens a file with the app the system chose for it.</summary>
    void OpenFile(string file);

    /// <summary>Moves a file or folder to the Recycle Bin (the trash); throws an <see cref="System.IO.IOException"/> when it can't.</summary>
    void Trash(string path);

    /// <summary>The user's Downloads folder, wherever they moved it.</summary>
    string DownloadsFolder { get; }

    void OpenUrl(Uri url);
}

/// <summary>An audio output: the id <see cref="IAudioOutputs.Play"/> takes, and the name the system shows for it.</summary>
internal sealed record AudioOutput(string Id, string Name);

/// <summary>
/// The system’s audio outputs, for the notification sounds on another output than the default (Settings › Notifications).
/// The page plays them itself on the default one; the browser engine doesn’t name the others without microphone access.
/// </summary>
internal interface IAudioOutputs
{
    Task<IReadOnlyList<AudioOutput>> ListAsync();

    /// <summary>Plays a sound file on <paramref name="device"/>, or on the default output when it’s gone; volume from 0 to 1.</summary>
    void Play(string file, double volume, string device);
}

/// <summary>What the system clipboard holds after a change: text (or files, as their paths), or an image as a PNG.</summary>
internal sealed record ClipboardContent(string? Text, byte[]? Png = null, int Width = 0, int Height = 0);

/// <summary>
/// The system clipboard's changes, for the Clipboard panel. Only where the system tells about them (Windows); without
/// one, it keeps only the copies made in Termilly.
/// </summary>
internal interface IClipboardWatch
{
    /// <summary>The clipboard changed, on the window's thread.</summary>
    event Action<ClipboardContent>? Changed;

    /// <summary>Starts listening, once the window is up.</summary>
    void Start();
}

/// <summary>The system clipboard's text, read by the host (macOS); elsewhere the page reads it itself.</summary>
internal interface IClipboardReader
{
    /// <summary>The text on the clipboard, or null when there's none.</summary>
    string? ReadText();
}

/// <summary>The system's notifications.</summary>
internal interface INotifier
{
    /// <summary>A notification was clicked: the terminal it was about.</summary>
    event Action<string>? Clicked;

    /// <summary>Shows a notification about a terminal; silent, without the system's sound.</summary>
    void Notify(string terminal, string title, string body, bool silent);

    void Withdraw(string terminal);
}

/// <summary>What the system tells about processes, for Settings › About and the ports on a terminal's row.</summary>
internal interface ISystemProcesses
{
    /// <summary>The TCP ports each terminal's processes listen on, by terminal id.</summary>
    IReadOnlyDictionary<string, int[]> TerminalPorts(IReadOnlyDictionary<string, int> sessionPids);

    /// <summary>The browser engine's own processes, counted as the app's.</summary>
    bool IsBrowserEngine(ProcessEntry process);

    /// <summary>What each of the browser engine's processes is for (<see cref="AppParts"/>), by its id; one that's left out is the engine's own.</summary>
    IReadOnlyDictionary<int, string> BrowserParts(IReadOnlyList<ProcessEntry> engine);
}

/// <summary>Starting the background host when the user signs in (Settings › General).</summary>
internal interface ISignInStart
{
    void Set(bool wanted, string hostExe);
}

internal static class PlatformServices
{
    /// <summary>Registers <paramref name="platform"/> as each platform interface it implements.</summary>
    public static IServiceCollection AddPlatform(this IServiceCollection services, object platform)
    {
        foreach (var contract in new[] { typeof(IPageSink), typeof(IAppWindow), typeof(IFileDialogs), typeof(IDesktopShell), typeof(INotifier), typeof(ISystemProcesses), typeof(ISignInStart), typeof(ICredentialStore), typeof(ISystemTheme), typeof(IWindowBackdrop) })
        {
            if (contract.IsInstanceOfType(platform))
            {
                services.AddSingleton(contract, platform);
            }
        }
        return services;
    }
}

/// <summary>Listening sockets matched to terminals through their process trees (both platforms' ports readers).</summary>
internal static class ListeningPorts
{
    /// <summary>The most ports shown on a terminal's row.</summary>
    private const int MaxPerTerminal = 8;

/// <summary>
    /// The ports each terminal's processes listen on. A coding agent's own sockets are left out (Codex listens on a
    /// random local port for itself): there's nothing to open there. What an agent starts, a dev server, still counts.
    /// </summary>
    /// <param name="isAgent">Whether a process is an agent itself; by default, by its program's name.</param>
    public static IReadOnlyDictionary<string, int[]> ByTerminal(IEnumerable<(int Pid, int Port)> listening, IReadOnlyDictionary<int, string> owners, Func<int, bool>? isAgent = null)
    {
        isAgent ??= IsAgentProcess;
        return listening.Where(l => owners.ContainsKey(l.Pid) && !isAgent(l.Pid)).GroupBy(l => owners[l.Pid])
            .ToDictionary(g => g.Key, g => g.Select(l => l.Port).Distinct().Order().Take(MaxPerTerminal).ToArray());
    }

    /// <summary>Whether a process is a coding agent's own program (claude, codex), by its name; false once it's gone.</summary>
    private static bool IsAgentProcess(int pid)
    {
        try
        {
            using var process = System.Diagnostics.Process.GetProcessById(pid);
            return AgentDefinitions.Find(process.ProcessName) is not null;
        }
        catch (Exception e) when (e is ArgumentException or InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            return false;
        }
    }

    /// <summary>
    /// Which terminal each process belongs to: a terminal's shell, and everything started from it, at any depth.
    /// A process whose parent is gone (it outlived the program that started it) belongs to no terminal.
    /// </summary>
    public static Dictionary<int, string> TerminalOwners(IReadOnlyDictionary<string, int> shells, IReadOnlyDictionary<int, int> parents)
    {
        var children = new Dictionary<int, List<int>>();
        foreach (var (pid, parent) in parents)
        {
            if (pid != parent)
            {
                (children.TryGetValue(parent, out var list) ? list : children[parent] = []).Add(pid);
            }
        }
        var owners = new Dictionary<int, string>();
        foreach (var (terminal, shell) in shells)
        {
            var queue = new Queue<int>([shell]);
            while (queue.TryDequeue(out var pid))
            {
                if (!owners.TryAdd(pid, terminal))
                {
                    continue; // already seen (PIDs reused in a loop)
                }
                foreach (var child in children.GetValueOrDefault(pid) ?? [])
                {
                    queue.Enqueue(child);
                }
            }
        }
        return owners;
    }
}

/// <summary>
/// The fonts installed: text fonts for the app font, the monospace ones among them for terminals, and those of them
/// with a real bold face (without one, bold is faked by smearing the regular glyphs, which looks blurry, so terminals
/// draw bold text at normal weight in those fonts).
/// </summary>
internal sealed record InstalledFonts(IReadOnlyList<string> All, IReadOnlyList<string> Monospace, IReadOnlyList<string> RealBold);

/// <summary>
/// What the window's background can be here (Settings › Appearance › Background): the effects its windows have
/// (BackgroundValues.Effect), and the address the page loads a background picture from, its file name added.
/// </summary>
internal interface IWindowBackdrop
{
    IReadOnlyList<string> Effects { get; }

    string PictureBase { get; }
}

/// <summary>The system's light or dark mode, for the "system" theme.</summary>
internal interface ISystemTheme
{
    bool PrefersLight { get; }
}

/// <summary>Reads which fonts are installed (slow: done once, in the background).</summary>
internal interface IFontCatalog
{
    InstalledFonts Read();
}

internal static class DesktopShellExtensions
{
    /// <summary>Shows a file or folder from a terminal in the file manager (selected, for a file); nothing for a path that isn't there.</summary>
    public static void ShowPath(this IDesktopShell desktop, string? path)
    {
        if (string.IsNullOrWhiteSpace(path))
        {
            return;
        }
        var full = Environment.ExpandEnvironmentVariables(path.Trim().Trim('"', '\''));
        if (System.IO.Directory.Exists(full))
        {
            desktop.OpenFolder(full);
        }
        else if (System.IO.File.Exists(full))
        {
            desktop.RevealFile(full);
        }
    }
}
