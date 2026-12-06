namespace Termilly.Desktop.Messaging;

// The Markdown files a team run's start page takes (js/teamstart.js, Features/StartFiles.cs).

internal static partial class FromPage
{
    /// <summary>The page asks for a Markdown file in the system's open dialog.</summary>
    internal sealed record StartFilesPick(string? RequestId = null) : IPageMessage
    {
        public static string Type => "startFiles:pick";
    }

    /// <summary>Files dropped on the start page: their paths come with the message (or in <see cref="Paths"/>).</summary>
    internal sealed record StartFilesRead(string? RequestId = null, IReadOnlyList<string>? Paths = null) : IPageMessage
    {
        public static string Type => "startFiles:read";
    }
}

/// <summary>A Markdown file the start page can use, and how long it is.</summary>
internal sealed record StartFile(string Path, int Lines);

internal static partial class ToPage
{
    /// <summary>The Markdown files found; none when the dialog was cancelled or nothing dropped could be used.</summary>
    internal sealed record StartFilesFound(string? RequestId, IReadOnlyList<StartFile> Files) : IHostMessage
    {
        public static string Type => "startFiles:found";
    }
}
