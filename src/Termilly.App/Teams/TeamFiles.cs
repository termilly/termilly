using System.IO;
using System.Text;

namespace Termilly.Desktop.Teams;

/// <summary>Reads the Markdown files picked for a run, when it starts.</summary>
internal interface ITeamFiles
{
    /// <summary>The file's text, or null when it's gone or can't be read.</summary>
    string? Read(string path);
}

internal sealed class TeamFiles : ITeamFiles
{
    public string? Read(string path)
    {
        try
        {
            return File.ReadAllText(path);
        }
        // An empty or malformed path from the page or an agent throws ArgumentException or NotSupportedException.
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException)
        {
            return null;
        }
    }
}

/// <summary>The goal a run is given: what you wrote, then each picked file under its path as a heading.</summary>
internal static class TeamGoal
{
    private const string Unreadable = "This file could not be read when the run started.";
    private const string NoPath = "(no path)";
    private const string Separator ="\n\n";

    public static string WithFiles(string written, string folder, IReadOnlyList<string?> files, ITeamFiles reader)
    {
        var text = new StringBuilder(written.Trim());
        foreach (var path in files)
        {
            text.Append(Separator).Append("## ").Append(Heading(folder, path)).Append(Separator).Append(Content(path, reader));
        }
        return text.ToString();
    }

    /// <summary>The paths that can be linked to: a null or blank entry from the page stays a note in the goal only.</summary>
    public static IReadOnlyList<string> Paths(IReadOnlyList<string?>? files) => [.. (files ?? []).Where(p => !string.IsNullOrWhiteSpace(p)).Select(p => p!)];

    private static string Content(string? path, ITeamFiles reader) => string.IsNullOrWhiteSpace(path) ? Unreadable : reader.Read(path) ?? Unreadable;

    /// <summary>The path from the run's folder, with /; a file elsewhere keeps its whole path.</summary>
    private static string Heading(string folder, string? path)
    {
        if (string.IsNullOrWhiteSpace(path))
        {
            return NoPath;
        }
        var whole = Slashes(path);
        var root = Slashes(folder).TrimEnd('/') + "/";
        return whole.StartsWith(root, StringComparison.OrdinalIgnoreCase) ? whole[root.Length..] : whole;
    }

    private static string Slashes(string path) => path.Replace(Path.DirectorySeparatorChar, '/').Replace(Path.AltDirectorySeparatorChar, '/');
}
