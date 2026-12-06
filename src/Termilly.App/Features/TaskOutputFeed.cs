using System.Text;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// Background tasks' output, live, for the page's task viewer and task windows (js/taskfeed.js): each file the page
/// asks for starts with all it has (its end past <see cref="TaskOutputLimits.KeptOutput"/>), then each piece written
/// to it is sent as it comes. Only the output files of tasks Termilly followed are read; the page can't name any other
/// file. A file rewritten, or one that grew past the limit between two looks, starts again.
/// </summary>
internal sealed class TaskOutputFeed : IMessageHandler, IDisposable
{
    /// <summary>How often the followed files are looked at.</summary>
    private static readonly TimeSpan Every = TimeSpan.FromMilliseconds(500);
    /// <summary>How much is sent in one message: a long history goes in pieces, so no one message is huge.</summary>
    internal const int PieceBytes = 1024 * 1024;
    private const char NewLine = '\n';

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

    public void Register(MessageRouter router) => router.On<FromPage.TaskOutputWatch>(m => Watch(m.Paths ?? []));

    /// <summary>Follows these files from now on, and no others: a new one starts with all it has.</summary>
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
                FromStart(path, followed);
            }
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
                    FromStart(path, followed);
                }
                else
                {
                    Send(path, followed, length, reset: false);
                }
            }
        }
    }

    /// <summary>
    /// Sends a file's text, in place of whatever the page had: all of it, or past the limit its end from the first
    /// whole line. Called under the gate.
    /// </summary>
    private void FromStart(string path, Followed followed)
    {
        followed.Decoder = Encoding.UTF8.GetDecoder();
        var length = _files.Length(path) ?? 0;
        followed.Offset = Math.Max(0, length - TaskOutputLimits.KeptOutput);
        if (!Send(path, followed, length, reset: true, cutFirstLine: followed.Offset > 0))
        {
            _page.Post(new ToPage.TaskOutput(path, "", Reset: true));
        }
    }

    /// <summary>
    /// Sends a file's bytes from where it was read up to <paramref name="length"/>, in pieces: the first one resets the
    /// page's text when <paramref name="reset"/>. Whether anything was sent. Called under the gate.
    /// </summary>
    private bool Send(string path, Followed followed, long length, bool reset, bool cutFirstLine = false)
    {
        var sent = false;
        while (followed.Offset < length
            && _files.Read(path, followed.Offset, (int)Math.Min(PieceBytes, length - followed.Offset)) is { Length: > 0 } bytes)
        {
            followed.Offset += bytes.Length;
            var text = Decode(followed, bytes);
            if (cutFirstLine)
            {
                // The line it starts inside is dropped, however many pieces it spans.
                var cut = text.IndexOf(NewLine);
                (text, cutFirstLine) = cut >= 0 ? (text[(cut + 1)..], false) : ("", true);
            }
            if (text.Length > 0 || (reset && !sent))
            {
                _page.Post(new ToPage.TaskOutput(path, text, Reset: reset && !sent));
                sent = true;
            }
        }
        return sent;
    }

    private static string Decode(Followed followed, byte[] bytes)
    {
        var chars = new char[followed.Decoder.GetCharCount(bytes, 0, bytes.Length, flush: false)];
        var count = followed.Decoder.GetChars(bytes, 0, bytes.Length, chars, 0, flush: false);
        return new string(chars, 0, count);
    }

    public void Dispose() => _timer.Dispose();
}
