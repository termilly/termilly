using System.Runtime.Versioning;
using Termilly.Desktop.Messaging;
using Termilly.Linux;
using Termilly.Shared;

namespace Termilly.Core.Tests;

/// <summary>What the menu bar on macOS has (MacMenuBar): plain data, so the same on every system.</summary>
[SupportedOSPlatform("linux")] // only data: runs anywhere
[SupportedOSPlatform("macos")]
public sealed class MacMenuBarTests
{
    private const MacMenuModifiers Cmd = MacMenuModifiers.Command;

    private static readonly IReadOnlyList<MacMenu> Menus = MacMenuBar.Menus;
    private static readonly List<MacMenuItem> Items = [.. Menus.SelectMany(m => m.Items).OfType<MacMenuItem>()];

    private static IEnumerable<string?> Titles(string menu) => Menus.Single(m => m.Title == menu).Items.Select(i => i?.Title);

    [Fact]
    public void Every_command_is_in_the_menus_once_and_no_other()
    {
        var used = Items.Select(i => i.Action).OfType<MacMenuAction.Command>().Select(c => c.Id);
        Assert.Equal(MenuCommands.All.Order(), used.Order());
    }

    [Fact]
    public void The_menus_have_these_items()
    {
        Assert.Equal(["Termilly", "Edit", "Shell", "View", "Window", "Help"], Menus.Select(m => m.Title));
        Assert.Equal(["New Terminal", "New Workspace", null, "Split Right", "Split Down", null, "Rename Terminal", "Close Terminal"], Titles("Shell"));
        Assert.Equal(
            ["Show or Hide Sidebar", "Search", "Notification Center", null, "Notepad", "To Do", "Files", "Git", "Schedules", null,
                "Bigger Text", "Smaller Text", "Reset Text Size"], Titles("View"));
        Assert.Equal(["Minimize", "Zoom", null, "Bring All to Front"], Titles("Window"));
        Assert.Equal(["Termilly Help"], Titles("Help"));
        Assert.DoesNotContain(Items, i => i.Title.EndsWith('…') || i.Title.EndsWith("...", StringComparison.Ordinal));
    }

    [Fact]
    public void The_app_menu_has_Settings_and_ends_in_Quit() =>
        Assert.Equal(
            [
                new("About Termilly", new MacMenuAction.Cocoa("orderFrontStandardAboutPanel:")),
                null,
                new("Settings", new MacMenuAction.Command(MenuCommands.Settings), new(",")),
                null,
                new("Hide Termilly", new MacMenuAction.Cocoa("hide:"), new("h")),
                new("Hide Others", new MacMenuAction.Cocoa("hideOtherApplications:"), new("h", Cmd | MacMenuModifiers.Option)),
                new("Show All", new MacMenuAction.Cocoa("unhideAllApplications:")),
                null,
                new("Quit Termilly", new MacMenuAction.Cocoa("terminate:"), new("q")),
            ],
            Menus[0].Items);

    [Fact]
    public void The_Edit_menu_is_the_one_every_Mac_app_has() =>
        Assert.Equal(
            [
                new("Undo", new MacMenuAction.Cocoa("undo:"), new("z")),
                new("Redo", new MacMenuAction.Cocoa("redo:"), new("z", Cmd | MacMenuModifiers.Shift)),
                null,
                new("Cut", new MacMenuAction.Cocoa("cut:"), new("x")),
                new("Copy", new MacMenuAction.Cocoa("copy:"), new("c")),
                new("Paste", new MacMenuAction.Cocoa("paste:"), new("v")),
                new("Select All", new MacMenuAction.Cocoa("selectAll:"), new("a")),
            ],
            Menus.Single(m => m.Title == MacMenuBar.EditTitle).Items);

    [Fact]
    public void No_key_is_there_twice()
    {
        var keys = Items.Select(i => i.Key).OfType<MacMenuKey>().ToList();
        Assert.Equal(keys.Distinct(), keys);
    }

    [Fact]
    public void The_only_command_with_a_key_is_Settings()
    {
        var item = Assert.Single(Items, i => i.Key is not null && i.Action is not MacMenuAction.Cocoa);
        Assert.Equal(new MacMenuItem("Settings", new MacMenuAction.Command(MenuCommands.Settings), new(",")), item);
        Assert.Null(Items.Single(i => i.Action == new MacMenuAction.Cocoa("arrangeInFront:")).Key);
    }

    [Fact]
    public void Only_Close_Rename_and_the_splits_need_a_terminal()
    {
        string[] Needing(MacMenuNeed need) =>
            [.. Items.Where(i => i.Needs == need).Select(i => Assert.IsType<MacMenuAction.Command>(i.Action).Id)];
        Assert.Equal([MenuCommands.RenameTerminal, MenuCommands.CloseTerminal], Needing(MacMenuNeed.TerminalToChange));
        Assert.Equal([MenuCommands.SplitRight, MenuCommands.SplitDown], Needing(MacMenuNeed.TerminalToSplit));
    }

    [Fact]
    public void Minimize_Zoom_and_Help_do_what_they_say()
    {
        MacMenuAction ActionOf(string title) => Items.Single(i => i.Title == title).Action;
        Assert.Equal(new MacMenuAction.Window(WindowActions.Minimize), ActionOf("Minimize"));
        Assert.Equal(new MacMenuAction.Window(WindowActions.Maximize), ActionOf("Zoom"));
        Assert.Equal(new MacMenuAction.Web(Product.DocsUrl), ActionOf("Termilly Help"));
    }
}
