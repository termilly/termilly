namespace Termilly.Desktop.Services;

/// <summary>
/// Why git failed, in its own words. Its first stderr line can be a warning it gave on the way (a file's line endings,
/// ssh adding a known host) that hides the error after it; and a merge conflict goes to stdout, leaving stderr empty.
/// </summary>
internal static class GitFailure
{
    /// <summary>Lines written on the way that never say why it stopped (git's are lower case, ssh's capitalised).</summary>
    private static readonly string[] NotTheReason = ["warning:", "hint:"];
    /// <summary>How a merge or rebase names a file that conflicts, on stdout.</summary>
    private const string Conflict = "CONFLICT";
    /// <summary>An error that lists files ends in this, and they follow on indented lines.</summary>
    private const string ListFollows = ":";
    /// <summary>How many listed files the reason names before "and N more".</summary>
    private const int FilesNamed = 3;

    /// <summary>git's reason, or null when it gave none (the caller says the exit code).</summary>
    public static string? Reason(ProcessResult result)
    {
        var lines = result.Error.Replace("\r\n", "\n").Split('\n');
        var at = Array.FindIndex(lines, l => l.Trim().Length > 0 && !NotTheReason.Any(p => l.TrimStart().StartsWith(p, StringComparison.OrdinalIgnoreCase)));
        return at < 0
            ? result.Text.Split('\n').Select(l => l.Trim()).FirstOrDefault(l => l.StartsWith(Conflict, StringComparison.Ordinal))
            : WithFiles(lines[at].Trim(), [.. lines.Skip(at + 1).TakeWhile(IsIndented).Select(l => l.Trim())]);
    }

    private static bool IsIndented(string line) => line.Length > 0 && char.IsWhiteSpace(line[0]) && line.Trim().Length > 0;

    /// <summary>"…merge: a, b, c, and 2 more": the files the error lists after its colon.</summary>
    private static string WithFiles(string reason, List<string> files)
    {
        if (files.Count == 0 || !reason.EndsWith(ListFollows, StringComparison.Ordinal))
        {
            return reason;
        }
        var named = string.Join(", ", files.Take(FilesNamed));
        return files.Count > FilesNamed ? $"{reason} {named}, and {files.Count - FilesNamed} more" : $"{reason} {named}";
    }
}
