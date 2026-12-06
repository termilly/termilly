using System.Text;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// Background tasks' output, live, for the page's task viewer and task windows (js/taskfeed.js): each file the page
/// asks for starts with its end, then each piece written to it is sent as it comes. Only the output files of tasks
/// Termilly followed are read; the page can't name any other file. A file rewritten, or one that grew by more than its
/// end between two looks, starts again from its end.
/// </summary>
internal sealed class TaskOutputFeed : IMessageHandler, IDisposable
{
    /// <summary>How often the followed files are looked at.</summary>
    private static readonly TimeSpan Every = TimeSpan.FromMilliseconds(500);
    /// <summary>How much of a file's end is sent when it's first followed: about a thousand lines.</summary>
    internal const int TailBytes = 64 * 1024;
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
                if (length < followed.Offset || length - followed.Offset > TailBytes)
                {
                    FromEnd(path, followed);
                }
                else
                {
                    Added(path, followed, (int)(length - followed.Offset));
                }
            }
        }
    }

    /// <summary>
    /// Sends a file's end, in place of whatever the page had: from the first whole line when it starts inside the file.
    /// Called under the gate.
    /// </summary>
    private void FromEnd(string path, Followed followed)
    {
        followed.Decoder = Encoding.UTF8.GetDecoder();
        var length = _files.Length(path) ?? 0;
        var start = Math.Max(0, length - TailBytes);
        var bytes = _files.Read(path, start, (int)(length - start)) ?? [];
        var text = Decode(followed, bytes);
        if (start > 0 && text.IndexOf(NewLine) is var cut and >= 0)
        {
            text = text[(cut + 1)..];
        }
        followed.Offset = start + bytes.Length;
        _page.Post(new ToPage.TaskOutput(path, text, Reset: true));
    }

    /// <summary>Sends what was added to a file. Called under the gate.</summary>
    private void Added(string path, Followed followed, int count)
    {
        if (_files.Read(path, followed.Offset, count) is not { Length: > 0 } bytes)
        {
            return;
        }
        followed.Offset += bytes.Length;
        if (Decode(followed, bytes) is { Length: > 0 } text)
        {
            _page.Post(new ToPage.TaskOutput(path, text, Reset: false));
        }
    }

    private static string Decode(Followed followed, byte[] bytes)
    {
        var chars = new char[followed.Decoder.GetCharCount(bytes, 0, bytes.Length, flush: false)];
        var count = followed.Decoder.GetChars(bytes, 0, bytes.Length, chars, 0, flush: false);
        return new string(chars, 0, count);
    }

    public void Dispose() => _timer.Dispose();
}
