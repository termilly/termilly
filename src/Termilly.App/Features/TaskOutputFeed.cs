using System.Text;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// Background tasks' output, live, for the page's task viewer and task windows (js/taskfeed.js): each file the page
/// asks for starts with its end (all of it up to <see cref="TaskOutputLimits.KeptOutput"/>), then each piece written
/// to it is sent as it comes; earlier parts are sent as the page asks for them, so all of a file can be read. Only the
/// output files of tasks Termilly followed are read; the page can't name any other file. A file rewritten, or one that
/// grew past the limit between two looks, starts again from its end.
/// </summary>
internal sealed class TaskOutputFeed : IMessageHandler, IDisposable
{
    /// <summary>How often the followed files are looked at.</summary>
    private static readonly TimeSpan Every = TimeSpan.FromMilliseconds(500);
    private const byte NewLine = (byte)'\n';
    /// <summary>A UTF-8 byte that continues a character (10xxxxxx): text read from inside a file can't start on one.</summary>
    private const byte ContinuationMask = 0b1100_0000;
    private const byte ContinuationBits = 0b1000_0000;

    private readonly PageChannel _page;
    private readonly ITaskFiles _tasks;
    private readonly IOutputFiles _files;
    private readonly Lock _gate = new();
    /// <summary>The followed files, each with how far it was read.</summary>
    private readonly Dictionary<string, Followed> _followed = new(FilePaths.Comparer);
    private readonly ITimer _timer;

    /// <summary>How far a file was read, and the decoder that keeps a character cut in two between reads.</summary>
    private sealed class Followed
    {
        public long Offset { get; set; }
        public Decoder Decoder { get; set; } = Encoding.UTF8.GetDecoder();
    }

    public TaskOutputFeed(PageChannel page, ITaskFiles tasks, IOutputFiles files, TimeProvider clock)
    {
        (_page, _tasks, _files) = (page, tasks, files);
        _timer = clock.CreateTimer(_ => Tick(), null, Every, Every);
    }

    public void Register(MessageRouter router)
    {
        router.On<FromPage.TaskOutputWatch>(m => Watch(m.Paths ?? []));
        router.On<FromPage.TaskOutputEarlier>(m => Earlier(m.Path ?? "", m.Before));
        router.On<FromPage.TaskOutputLatest>(m => Latest(m.Path ?? ""));
    }

    /// <summary>Follows these files from now on, and no others: a new one starts with its end.</summary>
    internal void Watch(IReadOnlyList<string> paths)
    {
        var wanted = paths.Where(_tasks.Knows).ToHashSet(FilePaths.Comparer);
        lock (_gate)
        {
            foreach (var gone in _followed.Keys.Where(p => !wanted.Contains(p)).ToList())
            {
                _followed.Remove(gone);
            }
            foreach (var path in wanted.Where(p => !_followed.ContainsKey(p)))
            {
                var followed = _followed[path] = new Followed();
                FromEnd(path, followed);
            }
        }
    }

    /// <summary>Sends a followed file's end again, in place of what the page has: its preview goes back to the latest.</summary>
    internal void Latest(string path)
    {
        lock (_gate)
        {
            if (_followed.TryGetValue(path, out var followed))
            {
                FromEnd(path, followed);
            }
        }
    }

    /// <summary>
    /// Sends a followed file's text before byte <paramref name="before"/>: up to <see cref="TaskOutputLimits.EarlierBytes"/>,
    /// from a line's start. Nothing for a file not followed, or one now shorter (rewritten: its new end is on its way).
    /// </summary>
    internal void Earlier(string path, long before)
    {
        lock (_gate)
        {
            if (!_followed.ContainsKey(path) || before <= 0 || _files.Length(path) is not { } length || before > length)
            {
                return;
            }
            var start = Math.Max(0, before - TaskOutputLimits.EarlierBytes);
            if (_files.Read(path, start, (int)(before - start)) is not { } bytes)
            {
                return;
            }
            var from = start > 0 ? WholeStart(bytes) : 0;
            // A character cut at the end is left out: it begins the text the page has.
            var text = Decode(Encoding.UTF8.GetDecoder(), bytes, from);
            _page.Post(new ToPage.TaskOutputEarlier(path, text, start + from, before));
        }
    }

    /// <summary>Sends what was written to each followed file since it was last looked at.</summary>
    internal void Tick()
    {
        lock (_gate)
        {
            foreach (var (path, followed) in _followed)
            {
                if (_files.Length(path) is not { } length || length == followed.Offset)
                {
                    continue;
                }
                if (length < followed.Offset || length - followed.Offset > TaskOutputLimits.KeptOutput)
                {
                    FromEnd(path, followed);
                }
                else
                {
                    Send(path, followed, length, reset: false, cutFirst: false);
                }
            }
        }
    }

    /// <summary>
    /// Sends a file's end, in place of whatever the page had: all of it up to the limit, else from the first whole line
    /// in it. Called under the gate.
    /// </summary>
    private void FromEnd(string path, Followed followed)
    {
        followed.Decoder = Encoding.UTF8.GetDecoder();
        var length = _files.Length(path) ?? 0;
        followed.Offset = Math.Max(0, length - TaskOutputLimits.KeptOutput);
        if (!Send(path, followed, length, reset: true, cutFirst: followed.Offset > 0))
        {
            _page.Post(new ToPage.TaskOutput(path, "", Reset: true, At: followed.Offset));
        }
    }

    /// <summary>
    /// Sends a file's bytes from where it was read up to <paramref name="length"/>, in pieces, each with where it starts:
    /// the first resets the page's text when <paramref name="reset"/>, and starts at a whole line when
    /// <paramref name="cutFirst"/>. Whether anything was sent. Called under the gate.
    /// </summary>
    private bool Send(string path, Followed followed, long length, bool reset, bool cutFirst)
    {
        var sent = false;
        while (followed.Offset < length
            && _files.Read(path, followed.Offset, (int)Math.Min(TaskOutputLimits.PieceBytes, length - followed.Offset)) is { Length: > 0 } bytes)
        {
            var from = cutFirst ? WholeStart(bytes) : 0;
            var at = followed.Offset + from;
            followed.Offset += bytes.Length;
            cutFirst = false;
            if (Decode(followed.Decoder, bytes, from) is var text && (text.Length > 0 || (reset && !sent)))
            {
                _page.Post(new ToPage.TaskOutput(path, text, Reset: reset && !sent, At: at));
                sent = true;
            }
        }
        return sent;
    }

    /// <summary>
    /// Where whole text starts in bytes read from inside a file: after its first line break, or, in one long line, at
    /// its first whole character, so a log of one long line still shows.
    /// </summary>
    internal static int WholeStart(byte[] bytes)
    {
        var lineBreak = Array.IndexOf(bytes, NewLine);
        if (lineBreak >= 0 && lineBreak + 1 < bytes.Length)
        {
            return lineBreak + 1;
        }
        var start = 0;
        while (start < bytes.Length && (bytes[start] & ContinuationMask) == ContinuationBits)
        {
            start++;
        }
        return start;
    }

    private static string Decode(Decoder decoder, byte[] bytes, int from)
    {
        var chars = new char[decoder.GetCharCount(bytes, from, bytes.Length - from, flush: false)];
        var count = decoder.GetChars(bytes, from, bytes.Length - from, chars, 0, flush: false);
        return new string(chars, 0, count);
    }

    public void Dispose() => _timer.Dispose();
}
