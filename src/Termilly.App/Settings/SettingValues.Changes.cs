namespace Termilly.Desktop;

/// <summary>The change preview's settings (Settings › Changes): kept apart so each file stays short.</summary>
internal static partial class SettingValues
{
    /// <summary>The change preview (Changes/, js/preview.js): where it opens.</summary>
    public static class ChangePlacement
    {
        public const string Split = "split";
        public const string Panel = "panel";
        public const string Float = "float";
        public const string Default = Split;
        public static readonly IReadOnlyList<string> All = [Split, Panel, Float];
    }

    /// <summary>
    /// What the change preview compares with: path, Termilly copies the file before Claude edits it; git, the file
    /// against HEAD; full, Claude's edits themselves are sent and replayed.
    /// </summary>
    public static class ChangeSource
    {
        public const string Path = "path";
        public const string Git = "git";
        public const string FullEdits = "full";
        public const string Default = Path;
        public static readonly IReadOnlyList<string> All = [Path, Git, FullEdits];
    }

    /// <summary>What the change preview shows: the diff, or the whole file (each tab switches; there's no setting).</summary>
    public static class ChangeView
    {
        public const string Diff = "diff";
        public const string File = "file";
    }

    /// <summary>Compare with the copy from before Claude's first edit in the list, or its last.</summary>
    public static class ChangeCompare
    {
        public const string Session = "session";
        public const string LastEdit = "last";
        public const string Default = Session;
        public static readonly IReadOnlyList<string> All = [Session, LastEdit];
    }

    /// <summary>When Claude changes another file while the preview is open: offer it, or switch to it.</summary>
    public static class ChangeFollow
    {
        public const string Offer = "offer";
        public const string Follow = "follow";
        public const string Default = Offer;
        public static readonly IReadOnlyList<string> All = [Offer, Follow];
    }

    /// <summary>A terminal's list of changes is kept until cleared (or the terminal closes), or per Claude session too.</summary>
    public static class ChangeKeep
    {
        public const string Terminal = "terminal";
        public const string PerSession = "session";
        public const string Default = Terminal;
        public static readonly IReadOnlyList<string> All = [Terminal, PerSession];
    }

    /// <summary>A file Claude created opens as the file itself, or as a diff with every line added.</summary>
    public static class ChangeNewFile
    {
        public const string File = "file";
        public const string Diff = "diff";
        public const string Default = File;
        public static readonly IReadOnlyList<string> All = [File, Diff];
    }

    /// <summary>Lines of context around a change.</summary>
    public static class ChangeContext
    {
        public const int Default = 3;
        public static readonly IReadOnlyList<int> All = [Default, 10, 25];
    }

    /// <summary>The largest file the preview copies and shows, in KB.</summary>
    public static class ChangeMaxFileKb
    {
        public const int Default = 2048;
        public static readonly IReadOnlyList<int> All = [512, Default, 8192];
    }

    public static class ChangeLayout
    {
        public const string Inline = "inline";
        public const string SideBySide = "sideBySide";
        public const string Default = Inline;
        public static readonly IReadOnlyList<string> All = [Inline, SideBySide];
    }
}
