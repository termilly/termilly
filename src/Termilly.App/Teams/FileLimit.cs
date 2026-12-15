using System.Text.RegularExpressions;

namespace Termilly.Desktop.Teams;

/// <summary>
/// The files a specialist may change: paths from the repository's top with /, where * stays within a folder, ** crosses
/// folders and a plain path is that file. No patterns: any file.
/// </summary>
internal sealed class FileLimit
{
    private const string Separator = ", ";
    private const char Slash = '/';
    private const string ThisFolder = "./";

    private readonly Regex[] _allowed;

    private FileLimit(IReadOnlyList<string> patterns)
    {
        Patterns = patterns;
        _allowed = [.. patterns.Select(Matcher)];
    }

    public IReadOnlyList<string> Patterns { get; }

    public bool AllowsAny => _allowed.Length == 0;

    /// <summary>The patterns as typed, made plain: trimmed, \ as /, from the top; blank ones left out.</summary>
    public static FileLimit Of(IReadOnlyList<string>? patterns) =>
        new([.. (patterns ?? []).Select(FromTop).Where(p => p.Length > 0)]);

    /// <summary>A run's specialist's limit, by its name; no specialist: any file.</summary>
    public static FileLimit For(TeamRun run, string? specialist) =>
        Of(specialist is null ? null : run.Team.Members.FirstOrDefault(m => m.Specialist?.Name == specialist)?.Specialist!.Files);

    /// <summary>Of these paths (as git names them), the ones it may not change.</summary>
    public IReadOnlyList<string> Outside(IReadOnlyList<string> paths) =>
        AllowsAny ? [] : [.. paths.Where(path => !_allowed.Any(a => a.IsMatch(path)))];

    public override string ToString() => string.Join(Separator, Patterns);

    /// <summary>A path or pattern as typed, made plain: trimmed, \ as /, from the repository's top.</summary>
    public static string FromTop(string pattern)
    {
        var plain = pattern.Trim().Replace('\\', Slash);
        while (plain.StartsWith(ThisFolder, StringComparison.Ordinal))
        {
            plain = plain[ThisFolder.Length..];
        }
        return plain.TrimStart(Slash);
    }

    private static Regex Matcher(string pattern)
    {
        // Escaped first, so only * means something; "**/" also matches no folder at all.
        var expression = Regex.Escape(pattern)
            .Replace(@"\*\*/", "(?:.*/)?", StringComparison.Ordinal)
            .Replace(@"\*\*", ".*", StringComparison.Ordinal)
            .Replace(@"\*", "[^/]*", StringComparison.Ordinal);
        return new Regex($@"\A{expression}\z", RegexOptions.CultureInvariant | RegexOptions.Singleline | RegexOptions.NonBacktracking);
    }
}
