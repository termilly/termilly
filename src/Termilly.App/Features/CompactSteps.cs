using System.Globalization;
using System.Text.RegularExpressions;
using Termilly.Desktop.Messaging;

namespace Termilly.Desktop.Features;

/// <summary>What's under a tool's line in the Termilly view, the same for every agent: the end of what a command printed, an edit's changes, how long it took.</summary>
internal static partial class CompactSteps
{
    /// <summary>The most of a command's output sent: its last lines, up to this many and this long in all.</summary>
    public const int MaxOutputLines = 150;
    private const int MaxOutput = 6000;
    /// <summary>The most of an edit sent: its first lines.</summary>
    public const int MaxDiffLines = 150;
    private const int MaxDiffLine = 400;
    private const int MaxCommand = 4000;
    /// <summary>Escape sequences are taken out of this much of an output's end: more than is sent, as they take room too.</summary>
    private const int MaxRaw = MaxOutput * 8;
    /// <summary>A step shorter than this says its tenths of a second.</summary>
    private const int TenthsBelowMs = 10_000;
    private const double MsPerSecond = 1000;
    private const string HunkStart = "@@";

    /// <summary>A command's step: what it printed, its whole text when its line shows less, and how long it took.</summary>
    public static CompactStep Command(string? command, string shown, string? output, string? took)
    {
        var (text, cut) = Tail(output);
        var whole = command?.Trim();
        return new CompactStep(Output: text, Short: cut ? true : null, Command: whole is null || whole == shown ? null : CompactText.Cut(whole, MaxCommand), Took: took);
    }

    /// <summary>An edit's step, from its diff's lines (hunk headers among them); null when there are none.</summary>
    public static CompactStep? Edit(IEnumerable<string> lines, string? took = null)
    {
        var kept = lines.Take(MaxDiffLines + 1).Select(l => CompactText.Cut(l.TrimEnd('\r'), MaxDiffLine)).ToList();
        return kept.Count == 0
            ? null
            : new CompactStep(Diff: string.Join('\n', kept.Take(MaxDiffLines)), Short: kept.Count > MaxDiffLines ? true : null, Took: took);
    }

    /// <summary>A new file's lines as a diff that adds them all.</summary>
    public static IEnumerable<string> Added(string? content) =>
        string.IsNullOrEmpty(content) ? [] : (content[^1] == '\n' ? content[..^1] : content).Split('\n').Select(l => "+" + l.TrimEnd('\r')).Prepend(Hunk(0, 1));

    /// <summary>A unified diff's lines from its first hunk: its file headers say what the line does already.</summary>
    public static IEnumerable<string> Hunks(string? diff) =>
        (diff ?? "").TrimEnd('\n', '\r').Split('\n').SkipWhile(l => !l.StartsWith(HunkStart, StringComparison.Ordinal));

    /// <summary>A hunk's header: the lines it starts at, before and after.</summary>
    public static string Hunk(long oldStart, long newStart) => string.Create(CultureInfo.InvariantCulture, $"{HunkStart} -{oldStart} +{newStart} {HunkStart}");

    /// <summary>How long a step took: "0.2s", "8.1s", then as a turn's ("41s", "2m 14s").</summary>
    public static string Took(double milliseconds) => milliseconds < TenthsBelowMs
        ? string.Create(CultureInfo.InvariantCulture, $"{Math.Max(0, milliseconds) / MsPerSecond:0.0}s")
        : CompactText.Duration((long)milliseconds);

    /// <summary>How long between two times; null without either.</summary>
    public static string? Took(DateTimeOffset? from, DateTimeOffset? to) => to - from is { } time ? Took(time.TotalMilliseconds) : null;

    /// <summary>A session file's time in Unix milliseconds; null when it isn't one.</summary>
    public static long? Millis(string? text) => Time(text)?.ToUnixTimeMilliseconds();

    /// <summary>A session file's time; null when it isn't one.</summary>
    public static DateTimeOffset? Time(string? text) =>
        DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var time) ? time : null;

    /// <summary>The end of an output as plain text, and whether that's less than all of it; null for an empty one.</summary>
    private static (string? Text, bool Cut) Tail(string? output)
    {
        if (string.IsNullOrWhiteSpace(output))
        {
            return (null, false);
        }
        var raw = output.Length > MaxRaw ? output[^MaxRaw..] : output;
        // A line drawn over itself (a progress bar) reads as it ended.
        var lines = Plain(raw).TrimEnd().Split('\n').Select(l => l.TrimEnd('\r')).Select(l => l[(l.LastIndexOf('\r') + 1)..]).ToList();
        var first = Math.Max(0, lines.Count - MaxOutputLines);
        var text = string.Join('\n', lines.Skip(first)).Trim('\n');
        var cut = first > 0 || raw.Length < output.Length;
        return text.Length > MaxOutput ? (FromNextLine(text[^MaxOutput..]), true) : (text.Length > 0 ? text : null, cut);
    }

    /// <summary>A text cut at its start, from its first whole line (a single long line stays as it's cut).</summary>
    private static string FromNextLine(string text) => text.IndexOf('\n') is var at and >= 0 ? text[(at + 1)..] : text;

    /// <summary>A text without its colours, cursor moves, titles and links.</summary>
    public static string Plain(string text) => Escapes().Replace(text, "");

    /// <summary>Colours and cursor moves (CSI), and titles and links (OSC).</summary>
    [GeneratedRegex(@"\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\^_=>78]")]
    private static partial Regex Escapes();
}
