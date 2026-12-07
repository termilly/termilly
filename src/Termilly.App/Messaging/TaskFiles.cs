namespace Termilly.Desktop.Messaging;

// The files and pictures attached to To do tasks (js/todofiles.js, Features/TaskFiles.cs).

internal static partial class FromPage
{
    /// <summary>The page asks where the tasks' files are, once its lists are in.</summary>
    internal sealed record TaskFilesFolder(string? RequestId = null) : IPageMessage
    {
        public static string Type => "taskFiles:folder";
    }

    /// <summary>Attaches files picked in the host's own dialog (where the page's can't tell their paths).</summary>
    internal sealed record TaskFilesPick(string? RequestId = null, string Task = "") : IPageMessage
    {
        public static string Type => "taskFiles:pick";
    }

    /// <summary>Attaches files: their paths come with the message (or in <see cref="Paths"/>).</summary>
    internal sealed record TaskFilesAdd(string? RequestId = null, string Task = "", IReadOnlyList<string>? Paths = null) : IPageMessage
    {
        public static string Type => "taskFiles:add";
    }

    /// <summary>Attaches content with no file of its own: <see cref="Text"/>, or <see cref="Data"/> in base64.</summary>
    internal sealed record TaskFilesWrite(string? RequestId = null, string Task = "", string Name = "", string? Text = null, string? Data = null) : IPageMessage
    {
        public static string Type => "taskFiles:write";
    }

    /// <summary>The page asks for a task's picture, to show it.</summary>
    internal sealed record TaskFilesPicture(string? RequestId = null, string Task = "", string Name = "") : IPageMessage
    {
        public static string Type => "taskFiles:picture";
    }

    /// <summary>Opens a task's file in its own app, or shows it in the file manager when opening it could run it.</summary>
    internal sealed record TaskFilesOpen(string Task = "", string Name = "") : IPageMessage
    {
        public static string Type => "taskFiles:open";
    }
}

/// <summary>A file as it was attached: the name the task keeps it under, and its size.</summary>
internal sealed record TaskFileView(string Name, long Size);

internal static partial class ToPage
{
    /// <summary>Where the tasks' files are: each task's in a folder named after its id.</summary>
    internal sealed record TaskFilesFolder(string? RequestId, string Folder) : IHostMessage
    {
        public static string Type => "taskFiles:folder";
    }

    /// <summary>The files attached, and why the others weren't.</summary>
    internal sealed record TaskFilesAdded(string? RequestId, IReadOnlyList<TaskFileView> Files, string? Error = null) : IHostMessage
    {
        public static string Type => "taskFiles:added";
    }

    /// <summary>A task's picture as a data: address; none when it's gone or can't be shown.</summary>
    internal sealed record TaskFilesPicture(string? RequestId, string? Picture) : IHostMessage
    {
        public static string Type => "taskFiles:picture";
    }
}
