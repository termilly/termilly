using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Termilly.Desktop.Messaging;

namespace Termilly.Desktop;

/// <summary>
/// Where a menu too tall for its window opens (js/menuwindow.js): a window over the whole screen, cut to the menus in it,
/// so everything around them stays seen and clickable. Cut rather than see-through: Windows 10 draws a see-through window
/// with nothing behind it white. Made the first time one is needed, then hidden between menus. The page places the menus
/// and says when they close; this window never closes on its own.
/// </summary>
[System.Diagnostics.CodeAnalysis.SuppressMessage("Reliability", "CA1001", Justification = "WPF never disposes a window: OnClosed disposes its browser.")]
internal sealed class MenuWindow : Window
{
    /// <summary>What Alt+F4 runs in its page (js/menuwindow.js).</summary>
    private const string AskToClose = "window.termillyClose && termillyClose()";

    private readonly WebView2 _web = new();
    /// <summary>The page of the window its menus are over, which gets the keys back.</summary>
    private WebView2? _over;
    /// <summary>Screen pixels per pixel of the page.</summary>
    private double _scale = 1;
    private bool _shown;
    private bool _closing;

    public MenuWindow()
    {
        Title = Product.Name;
        WindowStyle = WindowStyle.None;
        ResizeMode = ResizeMode.NoResize;
        ShowInTaskbar = false;
        ShowActivated = false;
        WindowStartupLocation = WindowStartupLocation.Manual;
        Left = Top = 0;
        Content = _web;
        SourceInitialized += (_, _) =>
        {
            WindowInterop.KeepOutOfAltTab(this);
            WindowBackdrop.Cloak(this, true);
            Cut([]);
        };
    }

    /// <summary>Readies its browser, out of sight, for the empty page window.open opens in it.</summary>
    public async Task<CoreWebView2> StartAsync(CoreWebView2Environment environment, string hostName)
    {
        Show();
        await _web.EnsureCoreWebView2Async(environment);
        var core = _web.CoreWebView2;
        BackgroundMemory.Follow(this, _web);
        core.SetVirtualHostNameToFolderMapping(hostName, AppPaths.WebRoot, CoreWebView2HostResourceAccessKind.Deny);
        ClipboardReadPermission.AllowForDetached(core, hostName);
        core.Settings.AreBrowserAcceleratorKeysEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.IsZoomControlEnabled = false;
        core.Settings.IsPinchZoomEnabled = false;
        return core;
    }

    public void Zoom(double factor) => _web.ZoomFactor = factor;

    /// <summary>Whether a menu of <paramref name="window"/>'s has the keys: that window is still the one in use.</summary>
    public bool IsActiveOver(Window window) => IsActive && Owner == window;

    /// <summary>Over the screen <paramref name="window"/> is on, drawing but out of sight until its first shape.</summary>
    public ScreenRoom Cover(Window window, WebView2 page)
    {
        _over = page;
        if (!_shown)
        {
            WindowBackdrop.Cloak(this, true);
            Cut([]);
        }
        Owner = window;
        Show();
        var (work, scale) = WindowPlacement.CoverScreenOf(this, window);
        _scale = scale * page.ZoomFactor;
        var origin = page.PointToScreen(new Point());
        return new ScreenRoom((work.X - origin.X) / _scale, (work.Y - origin.Y) / _scale, work.Width / _scale, work.Height / _scale);
    }

    /// <summary>Shows only these places of it. The first time since it was hidden, it comes up with the keys.</summary>
    public void Shape(IReadOnlyList<MenuArea> areas)
    {
        if (!IsVisible)
        {
            return; // hidden meanwhile
        }
        Cut(areas);
        // Not over another program the user went to while it was on its way.
        if (_shown || areas.Count == 0 || Owner is not { IsActive: true })
        {
            return;
        }
        _shown = true;
        WindowBackdrop.Cloak(this, false);
        Activate();
        _web.Focus();
    }

    /// <summary>Out of sight. The window it was over gets the keys back, unless the user has gone to another one.</summary>
    public void Dismiss()
    {
        var hadKeys = IsActive;
        var (owner, over) = (Owner, _over);
        if (hadKeys && owner is not null)
        {
            owner.Activate();
            over?.Focus();
        }
        _shown = false;
        _over = null;
        Hide();
        Owner = null; // a detached window closing takes the windows it owns with it
    }

    public void CloseNow()
    {
        _closing = true;
        Close();
    }

    protected override void OnClosing(CancelEventArgs e)
    {
        // Alt+F4 with a menu open: the page closes the menu, and this window stays for the next one.
        if (!_closing)
        {
            e.Cancel = true;
            _ = _web.CoreWebView2?.ExecuteScriptAsync(AskToClose);
        }
        base.OnClosing(e);
    }

    protected override void OnClosed(EventArgs e)
    {
        _web.Dispose();
        base.OnClosed(e);
    }

    /// <summary>Cuts the window to these places: nothing else of it shows or takes the pointer.</summary>
    private void Cut(IReadOnlyList<MenuArea> areas)
    {
        var all = CreateRectRgn(0, 0, 0, 0);
        foreach (var area in areas)
        {
            var corner = Pixels(area.Radius * 2);
            // A round rectangle leaves out its last pixel each way.
            var one = CreateRoundRectRgn(Pixels(area.X), Pixels(area.Y), Pixels(area.X + area.W) + 1, Pixels(area.Y + area.H) + 1, corner, corner);
            _ = CombineRgn(all, all, one, RGN_OR);
            _ = DeleteObject(one);
        }
        _ = SetWindowRgn(new WindowInteropHelper(this).Handle, all, true); // the window owns the region from here
    }

    private int Pixels(double page) => (int)Math.Round(page * _scale);

    private const int RGN_OR = 2;

    [DllImport("gdi32.dll")]
    private static extern IntPtr CreateRectRgn(int left, int top, int right, int bottom);

    [DllImport("gdi32.dll")]
    private static extern IntPtr CreateRoundRectRgn(int left, int top, int right, int bottom, int width, int height);

    [DllImport("gdi32.dll")]
    private static extern int CombineRgn(IntPtr result, IntPtr first, IntPtr second, int mode);

    [DllImport("gdi32.dll")]
    private static extern bool DeleteObject(IntPtr handle);

    [DllImport("user32.dll")]
    private static extern int SetWindowRgn(IntPtr hwnd, IntPtr region, bool redraw);
}
