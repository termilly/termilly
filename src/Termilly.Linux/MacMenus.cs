using System.Runtime.Versioning;
using static Termilly.Linux.MacObjC;

namespace Termilly.Linux;

/// <summary>
/// macOS: puts <see cref="MacMenuBar"/>'s menus in the menu bar. Photino makes one menu with Cut, Copy and Paste beside
/// Quit, so macOS takes it for the Edit menu and adds AutoFill, Dictation and Emoji below Quit. With an Edit menu of its
/// own they go there.
/// </summary>
[SupportedOSPlatform("macos")]
internal static class MacMenus
{
    private const string MenuClass = "NSMenu";
    private const string ItemClass = "NSMenuItem";

    /// <summary>
    /// Replaces Photino's menu bar. Items Cocoa does itself have no target, so what has the keyboard gets them (Copy,
    /// Paste) or the app (Quit: MacQuit); the others go to <paramref name="target"/> (MacMenuTarget).
    /// </summary>
    public static void Set(IntPtr target)
    {
        // The windows have the system's frame: macOS adds Enter Full Screen to View. Versions before it turned that off
        // in the app's saved defaults, so the setting is taken away again.
        Send(UserDefaults, "removeObjectForKey:", NsString("NSFullScreenMenuItemEverywhere"));
        var bar = Send(Send(Class(MenuClass), Cocoa.Alloc), "init");
        foreach (var menu in MacMenuBar.Menus)
        {
            Add(bar, menu, target);
        }
        // Not setWindowsMenu: too, which would have macOS add items of its own to Window.
        Send(App, "setMainMenu:", bar);
        Send(bar, Cocoa.Release);
    }

    private static void Add(IntPtr bar, MacMenu menu, IntPtr target)
    {
        var items = Send(Send(Class(MenuClass), Cocoa.Alloc), "initWithTitle:", NsString(menu.Title));
        foreach (var item in menu.Items)
        {
            AddOwned(items, item is null ? Send(Send(Class(ItemClass), "separatorItem"), Cocoa.Retain) : NewItem(item, target));
        }
        var holder = NewItem(menu.Title, IntPtr.Zero, "");
        Send(holder, "setSubmenu:", items);
        Send(items, Cocoa.Release);
        AddOwned(bar, holder);
    }

    private static IntPtr NewItem(MacMenuItem item, IntPtr target)
    {
        var cocoa = item.Action as MacMenuAction.Cocoa;
        var menuItem = NewItem(item.Title, Sel(cocoa?.Selector ?? MacMenuTarget.PickedSelector), item.Key?.Character ?? "");
        if (item.Key is { } key)
        {
            Send(menuItem, "setKeyEquivalentModifierMask:", new IntPtr((long)key.Modifiers));
        }
        if (cocoa is null)
        {
            Send(menuItem, Cocoa.SetTarget, target);
            Send(menuItem, "setTag:", MacMenuBar.TagOf(item));
        }
        return menuItem;
    }

    private static IntPtr NewItem(string title, IntPtr action, string key) =>
        Send(Send(Class(ItemClass), Cocoa.Alloc), "initWithTitle:action:keyEquivalent:", NsString(title), action, NsString(key));

    /// <summary>The menu keeps the item, so this code lets go of it.</summary>
    private static void AddOwned(IntPtr menu, IntPtr item)
    {
        Send(menu, "addItem:", item);
        Send(item, Cocoa.Release);
    }
}
