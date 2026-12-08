using System.Runtime.Versioning;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;
using Termilly.Shared;
using static Termilly.Linux.MacObjC;

namespace Termilly.Linux;

/// <summary>
/// macOS: what the menu bar's own items do when picked, and whether they're greyed out (those Cocoa does itself have no
/// target). Cocoa asks its app delegate, Photino's, which gets a method for each here; an item's tag says which it is
/// (<see cref="MacMenuBar.WithTag"/>). Everything but the page's news runs on the main thread.
/// </summary>
[SupportedOSPlatform("macos")]
internal static class MacMenuTarget
{
    /// <summary>The action of every item of ours.</summary>
    public const string PickedSelector = "termillyMenuItemPicked:";

    // The methods added to the app delegate: kept here so they're never collected.
    private static readonly ItemPicked OnPicked = Picked;
    private static readonly ItemValidating OnValidating = Validating;

    private delegate void ItemPicked(IntPtr self, IntPtr selector, IntPtr item);
    /// <summary>Answers a BOOL, which is one byte on every Mac.</summary>
    private delegate byte ItemValidating(IntPtr self, IntPtr selector, IntPtr item);

    private const byte Yes = 1;
    private const byte No = 0;

    private static PhotinoPlatform? _platform;
    private static PageChannel? _channel;
    /// <summary>What the page said last: until it has, there's no terminal to change or split.</summary>
    private static volatile FromPage.MenuState _state = new();

    /// <summary>Takes the items' clicks from now on, and returns the target to give them.</summary>
    public static IntPtr Hook(PhotinoPlatform platform, PageChannel channel)
    {
        _platform = platform;
        _channel = channel;
        platform.MenuStateChanged += state => _state = state;
        var target = AppDelegate;
        if (ClassOf(target) is var cls && cls != IntPtr.Zero)
        {
            AddMethod(cls, PickedSelector, OnPicked, VoidWithObject);
            AddMethod(cls, "validateMenuItem:", OnValidating, BoolWithObject);
        }
        return target;
    }

    private static void Picked(IntPtr self, IntPtr selector, IntPtr item) =>
        CocoaCallback.Answer(() => Run(ItemOf(item)?.Action), otherwise: false, CrashLog.Caught);

    private static byte Validating(IntPtr self, IntPtr selector, IntPtr item) =>
        CocoaCallback.Answer(() => IsEnabled(ItemOf(item)), otherwise: false, CrashLog.Caught) ? Yes : No;

    /// <summary>Does what an item is for; false when there's nothing to do.</summary>
    private static bool Run(MacMenuAction? action)
    {
        switch (action)
        {
            case MacMenuAction.Command command:
                _channel?.Post(new ToPage.MenuCommand(command.Id));
                return true;
            case MacMenuAction.Window window when InFront(window) is { } asked:
                _platform?.Act(asked);
                return true;
            case MacMenuAction.Web web:
                _platform?.OpenUrl(new Uri(web.Url));
                return true;
            default:
                return false;
        }
    }

    /// <summary>An item that isn't ours (null) is left as Cocoa has it without this method: enabled.</summary>
    private static bool IsEnabled(MacMenuItem? item) =>
        item is null || MacMenuBar.IsEnabled(item, _state, item.Action is MacMenuAction.Window window && InFront(window) is not null);

    private static MacMenuItem? ItemOf(IntPtr item) => MacMenuBar.WithTag(Send(item, "tag"));

    /// <summary>What the title bar of the window in front would ask; nothing when that isn't one of ours (a file dialog).</summary>
    private static FromPage.Window? InFront(MacMenuAction.Window window) => MacWindows.AskedOf(Send(App, "keyWindow"), window.Action);
}
