using Microsoft.Web.WebView2.Core;
using Termilly.Desktop.Messaging;

namespace Termilly.Desktop;

/// <summary>The window's side of the menus' own window (MenuWindow), which lets a menu run past this one's edges.</summary>
public partial class MainWindow
{
    /// <summary>The menus' window, from the first menu that needed it on.</summary>
    private MenuWindow? _menus;

    private async Task<CoreWebView2> OpenMenusAsync()
    {
        var window = new MenuWindow();
        _menus = window;
        // A menu with the keys leaves its window looking as in use as before.
        window.Activated += (_, _) => PostWindowState();
        window.Deactivated += (_, _) => PostWindowState();
        window.Closed += (_, _) => _menus = _menus == window ? null : _menus;
        var core = await window.StartAsync(Web.CoreWebView2.Environment, HostName);
        window.Zoom(Zoom);
        return core;
    }

    internal ScreenRoom? MakeMenuRoom(string? over)
    {
        var window = WindowNamed(over);
        return _menus?.Cover(window, window is DetachedWindow detached ? detached.Page : Web);
    }

    internal void ShapeMenus(IReadOnlyList<MenuArea> areas) => _menus?.Shape(areas);

    internal void HideMenus() => _menus?.Dismiss();
}
