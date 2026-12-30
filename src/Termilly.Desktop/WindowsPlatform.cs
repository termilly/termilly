using System.Diagnostics;
using System.IO;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Platform;
using Termilly.Desktop.Services;
using Termilly.Desktop.Features;

namespace Termilly.Desktop;

/// <summary>
/// What Windows does for the shared code (Platform/), around <see cref="MainWindow"/>: WebView2 messages, the
/// window, the system's dialogs, Explorer, toasts, the taskbar badge, the ports terminals listen on and starting the
/// background host at sign-in. Calls may come from any thread; what touches the window runs on its thread.
/// </summary>
internal sealed class WindowsPlatform(MainWindow window) :
    IPageSink, IAppWindow, IFileDialogs, IDesktopShell, INotifier, ISystemProcesses, ISignInStart, ISystemTheme, IWindowBackdrop
{
    /// <summary>Where Windows keeps whether apps use the light theme (1) or the dark one.</summary>
    private const string PersonalizeKey = @"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize";
    private const string AppsUseLightTheme = "AppsUseLightTheme";

    private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string RunValue = "Termilly background shells";
    private const string BrowserEngine = "msedgewebview2.exe";
    private const string Explorer = "explorer.exe";

    private Notifications? _notifications;

    public event Action<string>? Clicked;

    public void Send(string json) => window.Dispatcher.InvokeAsync(() => window.PostToPage(json));

    public bool PrefersLight => SystemPrefersLight;

    /// <summary>Whether Windows' apps are in light mode; also read before the window exists (UpdateGateWindow).</summary>
    public static bool SystemPrefersLight => Microsoft.Win32.Registry.GetValue(PersonalizeKey, AppsUseLightTheme, 0) is 1;

    // ---- The window ----

    public string? StartFolder => App.StartFolder;

    public void BringToFront() => window.Dispatcher.InvokeAsync(window.BringToFront);

    public void Act(FromPage.Window action) => window.HandleWindowAction(action);

    public void CloseNow() => window.Dispatcher.BeginInvoke(window.QuitNow);

    public void Quit() => window.Dispatcher.BeginInvoke(window.RequestQuit);

    public void ShowBadge(int count) => window.ShowBadge(count);

    public void WorkspaceSent() => window.ShowStartupLine(StartupLinePercent.Workspace);

    public void PageReady()
    {
        window.RevealPage();
        MainWindow.SignalUpdateHealthy();
    }

    public Task<string?> CapturePageAsync() => window.Dispatcher.InvokeAsync(window.CapturePageAsync).Task.Unwrap();

    public void ShowDragPicture(FromPage.DragPicture picture) => window.Dispatcher.Invoke(() => window.ShowDragPicture(picture));

    public ScreenRoom? MakeMenuRoom(string? over) => window.Dispatcher.Invoke(() => window.MakeMenuRoom(over));

    public void ShapeMenus(IReadOnlyList<MenuArea> areas) => window.Dispatcher.Invoke(() => window.ShapeMenus(areas));

    public void HideMenus() => window.Dispatcher.Invoke(window.HideMenus);

    /// <summary>No menu bar on Windows.</summary>
    public void ShowMenuState(FromPage.MenuState state)
    {
    }

    // ---- Dialogs: the page's messages arrive on the window's thread, so they open there and answer at once ----

    public Task<string?> PickFolderAsync(string title, string initial, string? over = null)
    {
        var dialog = new Microsoft.Win32.OpenFolderDialog { Title = title, InitialDirectory = initial };
        // Over the window it was asked from: owned by the main window, that one would come up over a detached window.
        return Task.FromResult(dialog.ShowDialog(window.WindowNamed(over)) == true ? dialog.FolderName : null);
    }

    public Task<IReadOnlyList<string>> PickFilesAsync(string title, string initial, string? over = null)
    {
        var dialog = new Microsoft.Win32.OpenFileDialog { Title = title, InitialDirectory = initial, Multiselect = true };
        return Task.FromResult<IReadOnlyList<string>>(dialog.ShowDialog(window.WindowNamed(over)) == true ? dialog.FileNames : []);
    }

    public Task<string?> PickLayoutToSaveAsync(string fileName)
    {
        var dialog = new Microsoft.Win32.SaveFileDialog
        {
            Title = "Export workspace layout",
            FileName = fileName,
            Filter = "Termilly layout (*.yml)|*.yml|All files (*.*)|*.*",
            DefaultExt = WorkspaceLayout.Extension,
        };
        return Task.FromResult(dialog.ShowDialog(window) == true ? dialog.FileName : null);
    }

    public Task<string?> PickZipToSaveAsync(string fileName)
    {
        var dialog = new Microsoft.Win32.SaveFileDialog
        {
            Title = "Export history",
            FileName = fileName,
            Filter = "Zip archive (*.zip)|*.zip",
            DefaultExt = ".zip",
        };
        return Task.FromResult(dialog.ShowDialog(window) == true ? dialog.FileName : null);
    }

    public Task<string?> PickLayoutToOpenAsync()
    {
        var dialog = new Microsoft.Win32.OpenFileDialog
        {
            Title = "Import workspace layout",
            Filter = "Termilly layout (*.yml;*.yaml)|*.yml;*.yaml|All files (*.*)|*.*",
        };
        return Task.FromResult(dialog.ShowDialog(window) == true ? dialog.FileName : null);
    }

    public Task<string?> PickTextToSaveAsync(string fileName, string? folder)
    {
        var dialog = new Microsoft.Win32.SaveFileDialog
        {
            Title = "Save note",
            FileName = fileName,
            Filter = SaveTextFilter,
            DefaultExt = AppPaths.TextExtension,
        };
        if (folder is not null)
        {
            dialog.InitialDirectory = folder;
        }
        return Task.FromResult(dialog.ShowDialog(window) == true ? dialog.FileName : null);
    }

    public Task<string?> PickTextToOpenAsync()
    {
        // Any file: the Notepad says so when one isn't text (Features/Notepad.cs).
        var dialog = new Microsoft.Win32.OpenFileDialog { Title = "Open in the Notepad", Filter = OpenTextFilter };
        return Task.FromResult(dialog.ShowDialog(window) == true ? dialog.FileName : null);
    }

    public Task<string?> PickMarkdownToOpenAsync()
    {
        var dialog = new Microsoft.Win32.OpenFileDialog { Title = "Markdown file for the goal", Filter = MarkdownFilter };
        return Task.FromResult(dialog.ShowDialog(window) == true ? dialog.FileName : null);
    }

    private static readonly string MarkdownFilter = NotepadFiles.WindowsFilter([NotepadFiles.Markdown]);

    public Task<string?> PickRoleToOpenAsync()
    {
        var dialog = new Microsoft.Win32.OpenFileDialog { Title = "Import instructions", Filter = MarkdownFilter };
        return Task.FromResult(dialog.ShowDialog(window) == true ? dialog.FileName : null);
    }

    public Task<string?> PickRoleToSaveAsync(string fileName, string? folder)
    {
        var dialog = new Microsoft.Win32.SaveFileDialog
        {
            Title = "Export instructions",
            FileName = fileName,
            Filter = MarkdownFilter,
            DefaultExt = MediaTypes.Extensions.Markdown,
            OverwritePrompt = true,
        };
        if (folder is not null)
        {
            dialog.InitialDirectory = folder;
        }
        return Task.FromResult(dialog.ShowDialog(window) == true ? dialog.FileName : null);
    }

    public Task<string?> PickCodeToSaveAsync(string fileName, string? folder)
    {
        var dialog = new Microsoft.Win32.SaveFileDialog
        {
            Title = "Save code",
            FileName = fileName,
            Filter = AnyFileFilter,
            DefaultExt = Path.GetExtension(fileName),
            InitialDirectory = folder ?? string.Empty,
        };
        return Task.FromResult(dialog.ShowDialog(window) == true ? dialog.FileName : null);
    }

    public Task<IReadOnlyList<string>> PickSchemesToOpenAsync()
    {
        var dialog = new Microsoft.Win32.OpenFileDialog { Title = "Import colour schemes", Filter = SchemeFilter, Multiselect = true };
        return Task.FromResult<IReadOnlyList<string>>(dialog.ShowDialog(window) == true ? dialog.FileNames : []);
    }

    public Task<string?> PickPictureToOpenAsync()
    {
        var dialog = new Microsoft.Win32.OpenFileDialog { Title = "Background picture", Filter = PictureFilter };
        return Task.FromResult(dialog.ShowDialog(window) == true ? dialog.FileName : null);
    }

    private static readonly string PicturePatterns = string.Join(';', BackgroundPictures.Types.Keys.Select(e => "*" + e));
    private static readonly string PictureFilter = $"Pictures ({PicturePatterns})|{PicturePatterns}";

    // ---- The window's background ----

    public IReadOnlyList<string> Effects => WindowBackdrop.Effects;

    public string PictureBase => WindowBackdrop.PictureBase;

    private static readonly string AnyFileFilter = NotepadFiles.WindowsFilter([NotepadFiles.Any]);
    private static readonly string SaveTextFilter = NotepadFiles.WindowsFilter(NotepadFiles.ToSave);
    private static readonly string SchemePatterns = string.Join(';', SchemeFiles.Extensions.Select(e => "*" + e));
    private static readonly string SchemeFilter = $"Colour schemes ({SchemePatterns})|{SchemePatterns}|All files (*.*)|*.*";
    private static readonly string OpenTextFilter = NotepadFiles.WindowsFilter(NotepadFiles.ToOpen);

    /// <summary>Never asked on Windows: the page's file input gives the files' paths.</summary>
    public Task<IReadOnlyList<string>> PickFilesAsync(string title) => Task.FromResult<IReadOnlyList<string>>([]);

    // ---- Explorer and the browser ----

    public void OpenFolder(string folder) => Process.Start(new ProcessStartInfo(Explorer, $"\"{folder}\"") { UseShellExecute = true });

    public void RevealFile(string file) => Process.Start(new ProcessStartInfo(Explorer, $"/select,\"{file}\"") { UseShellExecute = true });

    public void OpenFile(string file) => Process.Start(new ProcessStartInfo(file) { UseShellExecute = true });

    public void Trash(string path) => ShellFiles.Recycle(path);

    public string DownloadsFolder => ShellFiles.Downloads;

    public void OpenUrl(Uri url) => Process.Start(new ProcessStartInfo(url.AbsoluteUri) { UseShellExecute = true });

    // ---- Toasts ----

    public void Notify(string terminal, string title, string body, bool silent)
    {
        _notifications ??= new Notifications(clicked => Clicked?.Invoke(clicked));
        _notifications.Show(terminal, title, body, silent);
    }

    public void Withdraw(string terminal) => _notifications?.Withdraw(terminal);

    // ---- Processes ----

    public IReadOnlyDictionary<string, int[]> TerminalPorts(IReadOnlyDictionary<string, int> sessionPids) =>
        ListeningPorts.ByTerminal(Ports.Listening().Select(l => (l.Pid, l.Port)), ListeningPorts.TerminalOwners(sessionPids, Ports.ParentIds()));

    public bool IsBrowserEngine(ProcessEntry process) => process.Exe.Equals(BrowserEngine, StringComparison.OrdinalIgnoreCase);

    public IReadOnlyDictionary<int, string> BrowserParts(IReadOnlyList<ProcessEntry> engine) => window.Dispatcher.Invoke(window.BrowserParts);

    // ---- Sign-in ----

    /// <summary>Starts the background host at Windows sign-in (HKCU Run), or stops doing so.</summary>
    public void Set(bool wanted, string hostExe)
    {
        try
        {
            using var run = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(RunKey, writable: true);
            var present = run?.GetValue(RunValue) is not null;
            if (wanted && !present)
            {
                run?.SetValue(RunValue, $"\"{hostExe}\"");
            }
            else if (!wanted && present)
            {
                run?.DeleteValue(RunValue, throwOnMissingValue: false);
            }
        }
        catch (Exception e) when (e is UnauthorizedAccessException or System.Security.SecurityException or IOException)
        {
            // Left as it was; Settings still shows the choice.
        }
    }
}
