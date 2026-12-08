namespace Termilly.Desktop.Messaging;

// The menu bar (macOS): the commands its items run in the page, and which of them can be done now.

/// <summary>
/// The commands the menu bar runs. Those with a shortcut have its id (js/keymap.js takes it from here), which users'
/// settings keep their own keys under: the values never change.
/// </summary>
internal static class MenuCommands
{
    public const string NewTerminal = "newTerminal";
    public const string NewWorkspace = "newWorkspace";
    public const string SplitRight = "splitRight";
    public const string SplitDown = "splitDown";
    public const string RenameTerminal = "renameTerminal";
    public const string CloseTerminal = "closeTerminal";
    public const string ToggleSidebar = "toggleSidebar";
    public const string Search = "search";
    public const string Inbox = "inbox";
    public const string Notepad = "notepad";
    public const string Todo = "todo";
    public const string Files = "files";
    public const string Git = "git";
    public const string Schedules = "schedules";
    public const string Settings = "settings";
    /// <summary>The text size's keys are fixed, so these three aren't in Settings › Keyboard.</summary>
    public const string FontLarger = "fontLarger";
    public const string FontSmaller = "fontSmaller";
    public const string FontReset = "fontReset";
    /// <summary>All the text of a terminal, or of the text field with the keys: Cmd+A. The shortcut selectAll takes only what's in sight.</summary>
    public const string SelectAllText = "selectAllText";

    public static readonly IReadOnlyList<string> All =
    [
        NewTerminal, NewWorkspace, SplitRight, SplitDown, RenameTerminal, CloseTerminal, ToggleSidebar, Search, Inbox,
        Notepad, Todo, Files, Git, Schedules, Settings, FontLarger, FontSmaller, FontReset, SelectAllText
    ];
}

internal static partial class FromPage
{
    /// <summary>What the menu bar's items can do now, sent when it changes: the others are greyed out.</summary>
    /// <param name="CanChange">There's a terminal that may be closed and renamed.</param>
    /// <param name="CanSplit">There's a terminal that may be split.</param>
    /// <param name="CanSelect">There's a terminal, or a text field with the keys, whose text can be selected.</param>
    internal sealed record MenuState(bool CanChange = false, bool CanSplit = false, bool CanSelect = false) : IPageMessage
    {
        public static string Type => "menu:state";
    }
}

internal static partial class ToPage
{
    /// <summary>A menu item was picked: the page runs its command (one of <see cref="MenuCommands"/>).</summary>
    internal sealed record MenuCommand(string Id) : IHostMessage
    {
        public static string Type => "menu:command";
    }
}
