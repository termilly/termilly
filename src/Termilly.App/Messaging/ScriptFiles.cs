namespace Termilly.Desktop.Messaging;

// Code from an agent's reply, written to a file to run it, or where the user says (js/coderun.js, Features/ScriptFiles.cs).

internal static partial class FromPage
{
    /// <summary>Writes a script to a file; <paramref name="Shell"/> is the one it's for (js/codeblocks.js SCRIPT_KIND).</summary>
    internal sealed record ScriptKeep(string? RequestId = null, string Text = "", string Shell = "") : IPageMessage
    {
        public static string Type => "script:keep";
    }

    /// <summary>Saves code where the user picks, offering <paramref name="Name"/> in <paramref name="Folder"/>.</summary>
    internal sealed record ScriptSave(string? RequestId = null, string Text = "", string Name = "", string? Folder = null) : IPageMessage
    {
        public static string Type => "script:save";
    }
}

internal static partial class ToPage
{
    /// <summary>Where the script is, or why it couldn't be written; neither when the save dialog was cancelled.</summary>
    internal sealed record ScriptKept(string? RequestId, string? Path, string? Error = null) : IHostMessage
    {
        public static string Type => "script:kept";
    }
}
