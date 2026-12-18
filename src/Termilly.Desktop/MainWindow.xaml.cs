using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Web.WebView2.Core;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Platform;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>
/// Termilly's window on Windows: WebView2 showing the page, with its own title bar and the start-up loader. What the
/// page asks for is answered by <see cref="PageHost"/> (shared with Linux), with what Windows does its own way in
/// <see cref="WindowsPlatform"/>; this window adds the taskbar badge, the tray icon and global hotkeys. It is the
/// composition root on Windows: it builds the services once it exists.
/// </summary>
[System.Diagnostics.CodeAnalysis.SuppressMessage("Reliability", "CA1001", Justification = "WPF never disposes a window: OnClosing disposes what it owns.")]
public partial class MainWindow : Window
{
    // .local can stall the first resource requests for two seconds in WebView2.
    private const string HostName = "termilly.example";

    private readonly ServiceProvider _services;
    private readonly ISettingsStore _settings;
    private readonly PageChannel _channel;
    private readonly PageHost _page;
    private readonly WindowTheme _theme;
    private readonly QuitGate _quit;
    private GlobalHotkeys? _hotkeys;
    private TrayIcon? _tray;
    private int _badgeCount;
    private int? _jumpHotkey;

    /// <summary>The system-wide chord for "next terminal that needs me" (Settings › Terminal).</summary>
    public const string JumpChord = "Ctrl+Alt+J";
    /// <summary>The start-up screen shows at least this long before the page is shown anyway.</summary>
    private static readonly TimeSpan RevealTimeout = TimeSpan.FromSeconds(12);
    private static readonly TimeSpan RevealFade = TimeSpan.FromMilliseconds(160);
    /// <summary>How long a closing window waits for the page's last snapshot.</summary>
    private static readonly TimeSpan SnapshotWait = TimeSpan.FromSeconds(1.5);
    private const string WebViewFolder = "WebView2";
    private readonly StartupLine _line;
    private WindowPlacement.Target? _target;
    private readonly DispatcherTimer _revealFallback;
    private bool _closing;

    public MainWindow()
    {
        StartupLog.Mark("building services");
        _services = new ServiceCollection()
            .AddTermilly()
            .AddPlatform(new WindowsPlatform(this))
            .AddSingleton<ICredentialStore, WindowsCredentialStore>()
            .AddSingleton<IFontCatalog, WindowsFonts>()
            .AddSingleton<IAudioOutputs, WindowsAudio>()
            .AddSingleton<IUpdateInstaller, WindowsUpdateInstaller>()
            .AddSingleton<IGraphicsCards, WindowsGraphicsCards>()
            .AddSingleton<IMotionSetting, WindowsMotionSetting>()
            .AddSingleton<MotionFollower>()
            .AddSingleton<IClipboardWatch>(new WindowsClipboard(this))
            .BuildServiceProvider();
        _settings = _services.GetRequiredService<ISettingsStore>();
        _channel = _services.GetRequiredService<PageChannel>();
        _page = _services.GetRequiredService<PageHost>();
        _theme = _services.GetRequiredService<WindowTheme>();
        _quit = _services.GetRequiredService<QuitGate>();
        StartupLog.Mark("services built");
        _settings.Saved += _ => OnSettingsSaved();
        InitializeComponent();
        ContentRendered += OnStartupScreenPainted;
        WindowInterop.UseCustomChrome(this);
        // Termilly opens where the window was last closed (maximized, if it was), on the start-up screen until the
        // page is ready (RevealPage).
        // The backdrop first: it needs the window's handle, and set once the window shows (Restore shows a maximized
        // one), Windows 10 repaints the window in its colour until WPF draws again, a flash before the start-up screen.
        SourceInitialized += (_, _) => ApplyBackdrop();
        SourceInitialized += (_, _) => WindowPlacement.Restore(this, _target = WindowPlacement.Plan(new Size(MinWidth, MinHeight)));
        Stage.SizeChanged += (_, _) => FitPageToWindow();
        ApplyTheme();

        StartupMark.ShowIn(this, Loader, LoaderMark);
        _line = new StartupLine(LoaderTrack, LoaderFill);
        _line.Show(StartupLinePercent.Window);

        _revealFallback = StartRevealFallback();

        Loaded += async (_, _) =>
        {
            StartupLog.Mark("window loaded");
            _hotkeys = new GlobalHotkeys(this);
            _tray = CreateTray();
            _page.Start();
            StartupLog.Mark("services started");
            UpdateGlobalHotkeys();
            await InitializeWebViewAsync();
        };
    }

    private AppSettings Settings => _settings.Current;

    /// <summary>The whole app's size (Settings' zoom) as WebView2 takes it: 1 is as designed.</summary>
    private double Zoom => Settings.Interface.Zoom / (double)InterfaceSettings.DefaultZoom;

    /// <summary>The theme and the hotkeys follow Settings, in the detached windows' title bars too.</summary>
    private void OnSettingsSaved()
    {
        ApplyTheme();
        Web.ZoomFactor = Zoom;
        foreach (var window in _detached)
        {
            window.Recolor(_theme.Palette, Settings.Background);
            window.Zoom(Zoom);
        }
        UpdateGlobalHotkeys();
    }

    /// <summary>
    /// Colours the window and start-up screen to match the page's theme, so a light theme doesn't start with a black
    /// flash. Matches --bg and --accent in app.css.
    /// </summary>
    private void ApplyTheme()
    {
        var colors = _theme.Palette;
        var background = Brush(colors.Background);
        WindowInterop.Background = colors.Background;
        Background = background;
        Loader.Background = background;
        // No frame while starting: the start-up screen may fill the whole screen (a window closed maximized).
        // The frame is drawn in the background's colour rather than taken away, so the page keeps its size.
        Frame.BorderBrush = Loader.Visibility == Visibility.Visible ? background : Brush(colors.Frame);
        LoaderTrack.Background = Brush(colors.Frame);
        LoaderFill.Fill = Brush(colors.Accent);
        Web.DefaultBackgroundColor = System.Drawing.ColorTranslator.FromHtml(colors.Background);
        ApplyBackdrop();
    }

    /// <summary>
    /// See-through or solid, as Settings › Appearance › Background says (solid by default, as before). The start-up
    /// screen stays solid: it has its own background.
    /// </summary>
    private void ApplyBackdrop()
    {
        var background = Settings.Background;
        // Windows paints a see-through window black first: black is what the glass shows through.
        WindowInterop.Background = background.SeeThrough ? WindowInterop.Black : _theme.Palette.Background;
        WindowBackdrop.Apply(this, Web, background, !_theme.Palette.Light, _theme.Palette.Background);
    }

    private static SolidColorBrush Brush(string hex) => (SolidColorBrush)new BrushConverter().ConvertFromString(hex)!;

    /// <summary>
    /// Once the page says it's ready: the start-up screen fades, then the page, already at the window's size, takes
    /// its place.
    /// </summary>
    internal void RevealPage()
    {
        _revealFallback.Stop();
        if (_target is not { } target)
        {
            return;
        }
        _target = null;
        StartupLog.Mark("revealing the page");
        var fade = new System.Windows.Media.Animation.DoubleAnimation(0, RevealFade);
        fade.Completed += (_, _) =>
        {
            StartupLog.Mark("page shown");
            Canvas.SetLeft(Web, 0);
            Canvas.SetTop(Web, 0);
            Loader.Visibility = Visibility.Collapsed;
            Frame.BorderBrush = Brush(_theme.Palette.Frame);
            Activate();
            Web.Focus();
            RaiseDetached();
        };
        _line.Show(StartupLinePercent.FirstTerminal, RevealFade);
        LoaderBox.BeginAnimation(OpacityProperty, fade);
    }

    private void FitPageToWindow()
    {
        Web.Width = Stage.ActualWidth;
        Web.Height = Stage.ActualHeight;
    }

    private async Task InitializeWebViewAsync()
    {
        try
        {
            int? devtools = null;
#if DEBUG
            // Debug builds only: TERMILLY_DEVTOOLS_PORT opens the page to the DevTools protocol, for live tests
            // against a throwaway instance (TERMILLY_DATA_DIR). WebView2 doesn't always honour its own variable.
            if (int.TryParse(Environment.GetEnvironmentVariable("TERMILLY_DEVTOOLS_PORT"), out var devtoolsPort))
            {
                devtools = devtoolsPort;
            }
#endif
            // Detached windows share this environment, so Low memory reaches them too (it applies at the next start).
            var lowMemory = Settings.Terminal.LowMemory; // no graphics card at all, so none to pick
            var card = lowMemory ? null : DrawingCard.Pick(_services.GetRequiredService<IGraphicsCards>());
            if (card is { } picked)
            {
                StartupLog.Mark($"Remote Desktop: drawing on the screens' card ({picked.HighPart},{picked.LowPart})");
            }
            var motion = _services.GetRequiredService<MotionFollower>(); // notes the animations setting the browser starts with
            var options = PageCrashes.Options(BrowserArguments.For(lowMemory, devtools, card));
            var env = await CoreWebView2Environment.CreateAsync(
                userDataFolder: Path.Combine(AppPaths.DataDirectory, WebViewFolder), options: options);
            StartupLog.Mark("WebView2 environment created");
            await Web.EnsureCoreWebView2Async(env);
            StartupLog.Mark("WebView2 ready");
            _ = motion.Track(new WebViewMotion(Web.CoreWebView2, Dispatcher)); // the main page lasts as long as the app
        }
        catch (WebView2RuntimeNotFoundException)
        {
            RevealPage();
            MessageBox.Show(this, "The Microsoft Edge WebView2 Runtime is required.", Product.Name);
            Close();
            return;
        }

        var core = Web.CoreWebView2;
        BackgroundMemory.Follow(this, Web);
        PageCrashes.Follow(core);
        Web.ZoomFactor = Zoom;
        core.Settings.AreBrowserAcceleratorKeysEnabled = false; // let F5, Ctrl+F etc. reach the terminal
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.IsZoomControlEnabled = false;
        core.Settings.IsPinchZoomEnabled = false; // a touchpad pinch would zoom the whole window
        core.SetVirtualHostNameToFolderMapping(
            HostName, AppPaths.WebRoot, CoreWebView2HostResourceAccessKind.Deny);
        WindowBackdrop.MapPictures(core);
        core.WebMessageReceived += OnWebMessage;
        ClipboardReadPermission.AllowForPage(core, HostName);
        core.NewWindowRequested += OnNewWindowRequested;
        core.NavigationCompleted += (_, _) =>
        {
            StartupLog.Mark("page loaded");
            _line.Show(StartupLinePercent.Page);
            PostWindowState();
        };
        core.Navigate($"https://{HostName}/index.html");
    }

    private void OnWebMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        // Only Termilly's own page talks to the host (not a plugin's sandboxed frame, nor anything navigated to).
        if (!e.Source.StartsWith($"https://{HostName}/", StringComparison.OrdinalIgnoreCase))
        {
            return;
        }
        using var doc = JsonDocument.Parse(e.WebMessageAsJson);
        // Dropped or picked files come with the message, with their real paths (files:drop, sftp:put).
        var files = e.AdditionalObjects?.OfType<CoreWebView2File>().Select(f => f.Path).ToList();
        _page.OnMessage(doc.RootElement, files);
    }

    /// <summary>A message for the page, on the window's thread; dropped once the window is closing.</summary>
    internal void PostToPage(string json)
    {
        if (!_closing)
        {
            Web.CoreWebView2?.PostWebMessageAsJson(json);
        }
    }

    internal void HandleWindowAction(FromPage.Window msg)
    {
        // A detached window's title bar (the page names the window): that window does it.
        if (msg.Name is not null)
        {
            _detached.FirstOrDefault(w => w.PageWindowName == msg.Name)?.Act(msg);
            return;
        }
        switch (msg.Action)
        {
            case WindowActions.Minimize:
                WindowState = WindowState.Minimized; // to the tray instead, if Settings say so (OnStateChanged)
                break;
            case WindowActions.Maximize:
                WindowState = WindowState == WindowState.Maximized ? WindowState.Normal : WindowState.Maximized;
                break;
            case WindowActions.Close:
                Close(); // quits or goes to the tray, as Settings say (OnClosing)
                break;
            case WindowActions.Quit:
                RequestQuit();
                break;
            case WindowActions.Drag:
                WindowInterop.BeginNonClientDrag(this, WindowInterop.HTCAPTION);
                break;
            case WindowActions.Resize:
                if (WindowState == WindowState.Normal && msg.Edge is { } edge &&
                    WindowInterop.EdgeHitTests.TryGetValue(edge, out var hitTest))
                {
                    WindowInterop.BeginNonClientDrag(this, hitTest);
                }
                break;
        }
    }

    protected override void OnStateChanged(EventArgs e)
    {
        base.OnStateChanged(e);
        Frame.BorderThickness = new Thickness(WindowState == WindowState.Maximized ? 0 : 1);
        PostWindowState();
        // Minimized from the title bar, the taskbar or Win+Down: to the tray instead, if Settings say so.
        if (WindowState == WindowState.Minimized && Settings.Interface.MinimizeTo == SettingValues.MinimizeTo.Tray)
        {
            HideToTray();
        }
    }

    protected override void OnActivated(EventArgs e)
    {
        base.OnActivated(e);
        PostWindowState();
    }

    protected override void OnDeactivated(EventArgs e)
    {
        base.OnDeactivated(e);
        PostWindowState();
    }

    private void PostWindowState() => _channel.Post(new ToPage.WindowState(
        WindowState == WindowState.Maximized, WindowState == WindowState.Minimized, IsActive && WindowState != WindowState.Minimized));

    /// <summary>
    /// Registers or drops the system-wide "next terminal that needs me" shortcut. It brings Termilly forward and
    /// lets the page pick the terminal. If another app owns the chord, the page is told so Settings can say.
    /// </summary>
    private void UpdateGlobalHotkeys()
    {
        if (_hotkeys is null)
        {
            return;
        }
        if (Settings.Notifications.JumpHotkey && _jumpHotkey is null)
        {
            _jumpHotkey = _hotkeys.Register(JumpChord, () =>
            {
                BringToFront();
                _channel.Post(new ToPage.AgentsNext());
            });
            if (_jumpHotkey is null)
            {
                _channel.Post(new ToPage.HotkeyTaken(JumpChord));
            }
        }
        else if (!Settings.Notifications.JumpHotkey && _jumpHotkey is not null)
        {
            _hotkeys.Unregister(_jumpHotkey);
            _jumpHotkey = null;
        }

    }

    /// <summary>The taskbar button's overlay (TaskbarBadge): how many terminals need the user, none when nothing does.</summary>
    internal void ShowBadge(int count)
    {
        if (count == _badgeCount)
        {
            return;
        }
        _badgeCount = count;
        TaskbarItemInfo ??= new System.Windows.Shell.TaskbarItemInfo();
        TaskbarItemInfo.Overlay = count <= 0 ? null : TaskbarBadge.Render(count);
        TaskbarItemInfo.Description = count <= 0 ? Product.Name : $"Termilly: {count} terminal{(count == 1 ? " needs" : "s need")} you";
        _tray?.SetTip(TaskbarItemInfo.Description);
    }

    /// <summary>Closes unless already closing (the page's last snapshot and the time limit can both ask).</summary>
    internal void CloseOnce()
    {
        if (!_closing)
        {
            Close();
        }
    }

    protected override void OnClosing(CancelEventArgs e)
    {
        // Close (the title bar, Alt+F4, the taskbar) goes to the tray or asks before quitting, as Settings say.
        if (!_quit.Quitting)
        {
            e.Cancel = true;
            if (Settings.Interface.CloseAction == SettingValues.CloseAction.Tray)
            {
                HideToTray();
            }
            else
            {
                RequestQuit();
            }
            return;
        }
        // Ask the page for a last snapshot of what the terminals show, then close when it arrives (or after a
        // moment, if the page doesn't answer).
        if (_page.WantsLastSnapshot && Web.CoreWebView2 is not null)
        {
            e.Cancel = true;
            _page.RequestSnapshot();
            var fallback = new DispatcherTimer { Interval = SnapshotWait };
            fallback.Tick += (_, _) =>
            {
                fallback.Stop();
                CloseOnce();
            };
            fallback.Start();
            return;
        }
        _closing = true;
        foreach (var window in _detached.ToList())
        {
            window.CloseNow();
        }
        WindowPlacement.Save(this);
        _hotkeys?.Dispose();
        _tray?.Dispose();
        _services.Dispose(); // the page's host goes; shells the background host runs keep running
        base.OnClosing(e);
    }

}
