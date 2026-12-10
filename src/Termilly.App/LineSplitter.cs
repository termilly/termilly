using System.Buffers;

namespace Termilly.Desktop;

/// <summary>
/// Splits bytes that come in pieces (a file read as it grows, a program's output) into whole lines, a line able to span
/// pieces. A line longer than the limit (a tool's output, a file) is skipped unread.
/// </summary>
internal sealed class LineSplitter(int maxLine)
{
    /// <summary>One whole line; true when it changed what the reader keeps.</summary>
    public delegate bool LineReader(ReadOnlySpan<byte> line);

    private readonly ArrayBufferWriter<byte> _pending = new();
    private bool _skipping;

    /// <summary>Hands over the whole lines the piece completes; true when one of them changed something.</summary>
    public bool Feed(ReadOnlySpan<byte> span, LineReader line)
    {
        var changed = false;
        while (span.Length > 0)
        {
            var end = span.IndexOf((byte)'\n');
            var part = end < 0 ? span : span[..end];
            if (!_skipping)
            {
                if (_pending.WrittenCount + part.Length > maxLine)
                {
                    _skipping = true;
                    _pending.ResetWrittenCount();
                }
                else
                {
                    _pending.Write(part);
                }
            }
            if (end < 0)
            {
                break;
            }
            if (!_skipping)
            {
                changed |= line(_pending.WrittenSpan);
            }
            _pending.ResetWrittenCount();
            _skipping = false;
            span = span[(end + 1)..];
        }
        return changed;
    }
}
