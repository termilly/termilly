namespace Termilly.Desktop.Services;

/// <summary>
/// Why git failed, in its own words. Its first stderr line can be a warning it gave on the way (a file's line endings)
/// that hides the error after it; and a merge conflict goes to stdout, leaving stderr empty.
/// </summary>
internal static class GitFailure
{
    /// <summary>Lines git writes on the way that never say why it stopped.</summary>
    private static readonly string[] NotTheReason = ["warning:", "hint:"];
    /// <summary>How a merge or rebase names a file that conflicts, on stdout.</summary>
    private const string Conflict = "CONFLICT";

    /// <summary>git's reason, or null when it gave none (the caller says the exit code).</summary>
    public static string? Reason(ProcessResult result) =>
        result.ErrorLines.FirstOrDefault(l => !NotTheReason.Any(p => l.StartsWith(p, StringComparison.Ordinal)))
        ?? result.Text.Split('\n').Select(l => l.Trim()).FirstOrDefault(l => l.StartsWith(Conflict, StringComparison.Ordinal));
}
