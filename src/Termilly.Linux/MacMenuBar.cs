using Termilly.Desktop.Messaging;
using Termilly.Shared;

namespace Termilly.Linux;

/// <summary>The keys held with a menu item's key (Cocoa's NSEventModifierFlags).</summary>
[Flags]
internal enum MacMenuModifiers : ulong
{
    None = 0,
    Shift = 1 << 17,
    Option = 1 << 19,
    Command = 1 << 20,
}

/// <summary>A menu item's shortcut: the character, as Cocoa takes it, and what's held with it.</summary>
internal sealed record MacMenuKey(string Character, MacMenuModifiers Modifiers = MacMenuModifiers.Command);

/// <summary>What has to be there for a menu item to be enabled (<see cref="FromPage.MenuState"/>).</summary>
internal enum MacMenuNeed
{
    Nothing,
    TerminalToChange,
    TerminalToSplit,
    TextToSelect,
}

/// <summary>What a menu item does: exactly one of the records below.</summary>
internal abstract record MacMenuAction
{
    private MacMenuAction()
    {
    }

    /// <summary>The page runs a command (one of <see cref="MenuCommands"/>).</summary>
    internal sealed record Command(string Id) : MacMenuAction;

    /// <summary>Cocoa does it: the selector goes to whatever has the keyboard, or to the app.</summary>
    internal sealed record Cocoa(string Selector) : MacMenuAction;

    /// <summary>The window in front does it, as from its title bar (one of <see cref="WindowActions"/>).</summary>
    internal sealed record Window(string Action) : MacMenuAction;

    /// <summary>A page opens in the browser.</summary>
    internal sealed record Web(string Url) : MacMenuAction;
}

internal sealed record MacMenuItem(string Title, MacMenuAction Action, MacMenuKey? Key = null, MacMenuNeed Needs = MacMenuNeed.Nothing);

/// <summary>A menu of the bar; a null item is a separator line.</summary>
internal sealed record MacMenu(string Title, IReadOnlyList<MacMenuItem?> Items);

/// <summary>
/// What the menu bar on macOS has, as plain data: nothing here calls Cocoa, so it's tested on every system.
/// </summary>
internal static class MacMenuBar
{
    /// <summary>The Edit menu's title: macOS finds the Edit menu by it.</summary>
    public const string EditTitle = "Edit";

    private static readonly MacMenu App = new(Product.Name,
    [
        Cocoa($"About {Product.Name}", "orderFrontStandardAboutPanel:"),
        null,
        Command("Settings", MenuCommands.Settings) with { Key = new(",") },
        null,
        Cocoa($"Hide {Product.Name}", "hide:", new("h")),
        Cocoa("Hide Others", "hideOtherApplications:", new("h", MacMenuModifiers.Command | MacMenuModifiers.Option)),
        Cocoa("Show All", "unhideAllApplications:"),
        null,
        Cocoa($"Quit {Product.Name}", "terminate:", new("q")),
    ]);

    private static readonly MacMenu Edit = new(EditTitle,
    [
        Cocoa("Undo", "undo:", new("z")),
        Cocoa("Redo", "redo:", new("z", MacMenuModifiers.Command | MacMenuModifiers.Shift)),
        null,
        Cocoa("Cut", "cut:", new("x")),
        Cocoa("Copy", "copy:", new("c")),
        Cocoa("Paste", "paste:", new("v")),
        // Not Cocoa's: in a terminal that only selects in the hidden field its keys go to.
        Command("Select All", MenuCommands.SelectAllText, MacMenuNeed.TextToSelect) with { Key = new("a") },
    ]);

    private static readonly MacMenu Shell = new("Shell",
    [
        Command("New Terminal", MenuCommands.NewTerminal),
        Command("New Workspace", MenuCommands.NewWorkspace),
        null,
        Command("Split Right", MenuCommands.SplitRight, MacMenuNeed.TerminalToSplit),
        Command("Split Down", MenuCommands.SplitDown, MacMenuNeed.TerminalToSplit),
        null,
        Command("Rename Terminal", MenuCommands.RenameTerminal, MacMenuNeed.TerminalToChange),
        Command("Close Terminal", MenuCommands.CloseTerminal, MacMenuNeed.TerminalToChange),
    ]);

    private static readonly MacMenu View = new("View",
    [
        Command("Show or Hide Sidebar", MenuCommands.ToggleSidebar),
        Command("Search", MenuCommands.Search),
        Command("Notification Center", MenuCommands.Inbox),
        null,
        Command("Notepad", MenuCommands.Notepad),
        Command("To Do", MenuCommands.Todo),
        Command("Files", MenuCommands.Files),
        Command("Git", MenuCommands.Git),
        Command("Schedules", MenuCommands.Schedules),
        null,
        Command("Bigger Text", MenuCommands.FontLarger),
        Command("Smaller Text", MenuCommands.FontSmaller),
        Command("Reset Text Size", MenuCommands.FontReset),
    ]);

    private static readonly MacMenu Window = new("Window",
    [
        new("Minimize", new MacMenuAction.Window(WindowActions.Minimize)),
        new("Zoom", new MacMenuAction.Window(WindowActions.Maximize)),
        null,
        Cocoa("Bring All to Front", "arrangeInFront:"),
    ]);

    private static readonly MacMenu Help = new("Help",
    [
        new($"{Product.Name} Help", new MacMenuAction.Web(Product.DocsUrl)),
    ]);

    /// <summary>The menus from left to right, the app's own first. Below them: static fields are set in this order.</summary>
    public static readonly IReadOnlyList<MacMenu> Menus = [App, Edit, Shell, View, Window, Help];

    /// <summary>The items Termilly does itself, in order: an item's tag is its place here, from 1 (0 is Cocoa's "no tag").</summary>
    private static readonly List<MacMenuItem> Own =
        [.. Menus.SelectMany(m => m.Items).OfType<MacMenuItem>().Where(i => i.Action is not MacMenuAction.Cocoa)];

    /// <summary>The number the item is known by once it's in the menu bar; 0 for one Cocoa does.</summary>
    public static int TagOf(MacMenuItem item) => Own.IndexOf(item) + 1;

    /// <summary>The item with a tag of <see cref="TagOf"/>; null for any other.</summary>
    public static MacMenuItem? WithTag(nint tag) => tag >= 1 && tag <= Own.Count ? Own[(int)tag - 1] : null;

    /// <summary>Whether an item can be picked now; greyed out otherwise.</summary>
    /// <param name="state">What the page said last.</param>
    /// <param name="windowInFront">One of Termilly's windows has the keyboard, so there's one to minimize or zoom.</param>
    public static bool IsEnabled(MacMenuItem item, FromPage.MenuState state, bool windowInFront) => item switch
    {
        { Action: MacMenuAction.Window } => windowInFront,
        { Needs: MacMenuNeed.TerminalToChange } => state.CanChange,
        { Needs: MacMenuNeed.TerminalToSplit } => state.CanSplit,
        { Needs: MacMenuNeed.TextToSelect } => state.CanSelect,
        _ => true,
    };

    private static MacMenuItem Command(string title, string id, MacMenuNeed needs = MacMenuNeed.Nothing) =>
        new(title, new MacMenuAction.Command(id), Needs: needs);

    private static MacMenuItem Cocoa(string title, string selector, MacMenuKey? key = null) =>
        new(title, new MacMenuAction.Cocoa(selector), key);
}
