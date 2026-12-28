using System.ComponentModel;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Shell;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Termilly.Desktop.Messaging;

namespace Termilly.Desktop;

/// <summary>
/// A terminal, the Notepad or the Snippets window in a window of its own on Windows (js/windows.js). The page opens it
/// with window.open and moves the element into it. Like the main window it has no title bar of its own: the element's
/// header is it, with the window's buttons, and the page asks this window to move, size, minimize or maximize
/// (<see cref="Act"/>). The main page keeps everything that happens in it, so closing this window (Alt+F4) asks the
/// page (the termillyClose it gives the window), which takes the element back and then closes it.
/// </summary>
[System.Diagnostics.CodeAnalysis.SuppressMessage("Reliability", "CA1001", Justification = "WPF never disposes a window: OnClosed disposes its browser.")]
internal sealed class DetachedWindow : Window
{
    /// <summary>What the window runs when the user closes it: the page closes it once it has taken back what it shows.</summary>
    private const string AskToClose = "window.termillyClose ? termillyClose() : window.close()";
    private const double MinSize = 240;
    /// <summary>The frame around the page, as the main window's (MainWindow.xaml).</summary>
    private const double FrameWidth = 1;
    /// <summary>How see-through the window is while it's dragged over a place it would land in the main window.</summary>
    private const double LandingOpacity = 0.5;

    private readonly WebView2 _web = new();
    private readonly Border _frame = new() { BorderThickness = new Thickness(FrameWidth) };
    /// <summary>Set once the page has closed it (window.close()): this close goes through.</summary>
    private bool _closedByPage;
    /// <summary>While a move its title bar started is under way (a resize isn't one): its steps are reported.</summary>
    private bool _moving;
    /// <summary>The colours and background it has, applied again once it has a handle.</summary>
    private ThemeWindowColors _colors;
    private BackgroundSettings _background;

    private const int WM_DISPLAYCHANGE = 0x007E;
    private const int WM_MOVING = 0x0216;
    private const int WM_EXITSIZEMOVE = 0x0232;

    /// <summary>
    /// Moved by its title bar: each step of the move (false), and once more when it's let go (true). The main window
    /// tells the page where the pointer is over it, so a terminal can be dropped back into its layout.
    /// </summary>
    public event Action<DetachedWindow, bool>? Moved;

    /// <summary>window.open's name for it (its target), which the page uses to act on it.</summary>
    public string PageWindowName { get; }

    public DetachedWindow(string name, ThemeWindowColors colors, BackgroundSettings background, CoreWebView2WindowFeatures features)
    {
        PageWindowName = name;
        (_colors, _background) = (colors, background);
        Title = Product.Name;
        MinWidth = MinHeight = MinSize;
        Icon = BitmapFrame.Create(new Uri(AppPaths.IconFile));
        // No caption or control box of its own, as the main window: the page's header is its title bar.
        WindowStyle = WindowStyle.None;
        ResizeMode = ResizeMode.CanResize;
        WindowChrome.SetWindowChrome(this, new WindowChrome
        {
            CaptionHeight = 0, ResizeBorderThickness = new Thickness(0), GlassFrameThickness = new Thickness(0, 0, 0, 1),
            CornerRadius = new CornerRadius(0), UseAeroCaptionButtons = false,
        });
        WindowInterop.UseCustomChrome(this, sharpIcons: false);
        SourceInitialized += (_, _) => HwndSource.FromHwnd(new WindowInteropHelper(this).Handle).AddHook(OnMessage);
        SourceInitialized += (_, _) => Recolor(_colors, _background); // see-through needs the window's handle
        _frame.Child = _web;
        Content = _frame;
        Recolor(colors, background);
        // window.open's size is the page's; the frame goes around it.
        if (features.HasSize)
        {
            Width = features.Width + (2 * FrameWidth);
            Height = features.Height + (2 * FrameWidth);
        }
        // window.open's place is the page's too (where it says it is, window.screenX), inside the frame. WebView2 hands
        // it over unsigned, though it can be left of or above the screen's corner (a monitor there, or a panel let go
        // with its corner past the edge): read as it was meant, -172 rather than 4294967124, which WPF throws on.
        if (features.HasPosition)
        {
            WindowStartupLocation = WindowStartupLocation.Manual;
            Left = unchecked((int)features.Left) - FrameWidth;
            Top = unchecked((int)features.Top) - FrameWidth;
        }
    }

    /// <summary>
    /// Shows the window and readies its browser for the page window.open opens in it, served from the same folder
    /// under the same host name as the main page (each browser has its own mapping).
    /// </summary>
    public async Task<CoreWebView2> StartAsync(CoreWebView2Environment environment, string hostName)
    {
        LocationChanged += (_, _) => ReportPlace();
        SizeChanged += (_, _) => ReportPlace();
        Show();
        WindowPlacement.KeepOnScreen(this); // the place it remembers may be on a monitor that's gone
        await _web.EnsureCoreWebView2Async(environment);
        var core = _web.CoreWebView2;
        BackgroundMemory.Follow(this, _web);
        core.SetVirtualHostNameToFolderMapping(hostName, AppPaths.WebRoot, CoreWebView2HostResourceAccessKind.Deny);
        WindowBackdrop.MapPictures(core);
        ClipboardReadPermission.AllowForDetached(core, hostName);
        core.Settings.AreBrowserAcceleratorKeysEnabled = false; // F5, Ctrl+F etc. reach the terminal
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.IsZoomControlEnabled = false;
        core.Settings.IsPinchZoomEnabled = false; // a touchpad pinch would zoom the whole window
        core.DocumentTitleChanged += (_, _) => Title = core.DocumentTitle is { Length: > 0 } title ? title : Product.Name;
        core.WindowCloseRequested += (_, _) =>
        {
            _closedByPage = true;
            Close();
        };
        return core;
    }

    /// <summary>
    /// Moved or resized as a normal window (not maximized or minimized): its page's place and size, inside the frame,
    /// in the page's pixels (the inverse of window.open's, in the constructor).
    /// </summary>
    public event Action<DetachedWindow, Rect>? Placed;

    private void ReportPlace()
    {
        if (WindowState != WindowState.Normal || !IsVisible || double.IsNaN(Left) || double.IsNaN(Top))
        {
            return;
        }
        Placed?.Invoke(this, new Rect(Left + FrameWidth, Top + FrameWidth,
            Math.Max(0, ActualWidth - (2 * FrameWidth)), Math.Max(0, ActualHeight - (2 * FrameWidth))));
    }

    /// <summary>What it shows, for a menu placed over it (MenuWindow).</summary>
    public WebView2 Page => _web;

    /// <summary>The whole app's size (Settings' zoom; 1 is as designed), as the main window's.</summary>
    public void Zoom(double factor) => _web.ZoomFactor = factor;

    /// <summary>The theme or the background changed: the background, frame and see-through follow, as the main window's.</summary>
    public void Recolor(ThemeWindowColors colors, BackgroundSettings background)
    {
        (_colors, _background) = (colors, background);
        Background = Brush(colors.Background);
        _frame.BorderBrush = Brush(colors.Frame);
        _web.DefaultBackgroundColor = System.Drawing.ColorTranslator.FromHtml(colors.Background);
        WindowBackdrop.Apply(this, _web, background, !colors.Light, colors.Background);
    }

    private static SolidColorBrush Brush(string hex) => (SolidColorBrush)new BrushConverter().ConvertFromString(hex)!;

    /// <summary>What its title bar (the page's header) asks: minimize, maximize or restore, move, or resize from an edge.</summary>
    public void Act(FromPage.Window action)
    {
        switch (action.Action)
        {
            case WindowActions.Minimize:
                WindowState = WindowState.Minimized;
                break;
            case WindowActions.Maximize:
                WindowState = WindowState == WindowState.Maximized ? WindowState.Normal : WindowState.Maximized;
                break;
            case WindowActions.Drag:
                // Windows moves it until the button is let go; its steps come to OnMessage. Started once this page
                // message is handled: WebView2 holds the page's next messages until then, and the page answers the
                // steps (shrinking the window over a place it would land) while it moves.
                Dispatcher.BeginInvoke(() =>
                {
                    _moving = true;
                    WindowInterop.BeginNonClientDrag(this, WindowInterop.HTCAPTION);
                    _moving = false;
                });
                break;
            case WindowActions.Fade:
            case WindowActions.Solid:
                // Over a place it would land: see-through, so the place shows under it.
                WindowInterop.SeeThrough(this, action.Action == WindowActions.Fade ? LandingOpacity : null);
                break;
            case WindowActions.Resize when WindowState == WindowState.Normal && action.Edge is { } edge
                && WindowInterop.EdgeHitTests.TryGetValue(edge, out var hitTest):
                WindowInterop.BeginNonClientDrag(this, hitTest);
                break;
            case WindowActions.Grow when WindowState == WindowState.Normal && action.By is { } by:
                // The page's pixels, as the whole app's zoom draws them.
                WindowPlacement.GrowTaller(this, by * _web.ZoomFactor);
                break;
            case WindowActions.Focus:
                BringToFront();
                break;
            case WindowActions.OnTop:
            case WindowActions.NotOnTop:
                Topmost = action.Action == WindowActions.OnTop;
                break;
        }
    }

    /// <summary>The steps of a move its title bar started, and its end.</summary>
    private IntPtr OnMessage(IntPtr hwnd, int msg, IntPtr wParam, IntPtr lParam, ref bool handled)
    {
        if (msg == WM_DISPLAYCHANGE)
        {
            // A monitor went (a remote desktop session has fewer): after Windows has moved what it moves itself.
            Dispatcher.BeginInvoke(DispatcherPriority.Background, () => WindowPlacement.KeepOnScreen(this));
        }
        else if (_moving && msg == WM_MOVING)
        {
            Moved?.Invoke(this, false);
        }
        else if (_moving && msg == WM_EXITSIZEMOVE)
        {
            _moving = false;
            Moved?.Invoke(this, true);
        }
        return IntPtr.Zero;
    }

    /// <summary>To the front, out of the taskbar if it was minimized.</summary>
    public void BringToFront()
    {
        WindowPlacement.KeepOnScreen(this);
        if (WindowState == WindowState.Minimized)
        {
            WindowState = WindowState.Normal;
        }
        Activate();
        _web.Focus();
    }

    /// <summary>Closed by the main window going away: no asking the page, which is going too.</summary>
    public void CloseNow()
    {
        _closedByPage = true;
        Close();
    }

    protected override void OnClosing(CancelEventArgs e)
    {
        // Alt+F4, the taskbar's Close: the page takes back what it shows first (it may ask about changes not saved),
        // then closes the window itself.
        if (!_closedByPage && _web.CoreWebView2 is { } core)
        {
            e.Cancel = true;
            _ = core.ExecuteScriptAsync(AskToClose);
            return;
        }
        base.OnClosing(e);
    }

    protected override void OnClosed(EventArgs e)
    {
        _web.Dispose();
        base.OnClosed(e);
    }
}
