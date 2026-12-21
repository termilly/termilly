using System.IO;
using System.Text;

namespace Termilly.Desktop;

/// <summary>How many recent commits a shallow clone gets (git clone --depth): one at least.</summary>
internal readonly record struct CloneDepth
{
    public int Commits { get; }

    public CloneDepth(int commits) => Commits = commits >= 1 ? commits : throw new IOException("The depth is one commit at least.");

    /// <summary>The depth the page asked for, or none (a full clone) when it asked for none.</summary>
    public static CloneDepth? From(int? commits) => commits is { } n ? new CloneDepth(n) : null;
}

/// <summary>
/// git's error output cut into lines as it comes: a progress line ends in "\r" (the next one writes over it), any other
/// in "\n". Each whole line, trimmed and not blank, goes to the listener; a piece of a line waits for the rest.
/// </summary>
internal sealed class ProgressLines(Action<string> line)
{
    private static readonly char[] Ends = ['\r', '\n'];
    /// <summary>The most of one line kept, in characters.</summary>
    internal const int MaxLine = 4096;
    private readonly StringBuilder _partial = new();

    public void Add(string piece)
    {
        var start = 0;
        int end;
        while ((end = piece.IndexOfAny(Ends, start)) >= 0)
        {
            Keep(piece, start, end - start);
            var whole = _partial.ToString().Trim();
            _partial.Clear();
            if (whole.Length > 0)
            {
                line(whole);
            }
            start = end + 1;
        }
        Keep(piece, start, piece.Length - start);
    }

    /// <summary>A piece of a line: past a screen's worth (a line that never ends isn't progress), the rest is dropped.</summary>
    private void Keep(string piece, int start, int count) => _partial.Append(piece, start, Math.Min(count, Math.Max(0, MaxLine - _partial.Length)));
}
