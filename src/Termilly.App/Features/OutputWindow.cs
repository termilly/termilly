using System.Text;
using Termilly.Desktop.Messaging;

namespace Termilly.Desktop.Features;

/// <summary>
/// Send the first keystroke straight through. While xterm is still parsing, combine subsequent PTY
/// reads into larger writes. A full window slows the reader, never the dispatcher handling replies, and only once
/// <see cref="HeldChars"/> wait: a burst (an agent drawing its whole conversation as it resumes, while the page is busy
/// starting) is kept for the page rather than stalling the program that wrote it.
/// </summary>
internal sealed class OutputWindow(string id, Action<ToPage.Output> post) : IDisposable
{
    internal const int BatchChars = 32 * 1024;
    internal const int Window = 4;
    /// <summary>How much output waits for the page before the reader is slowed: endless output stays bounded.</summary>
    internal const int HeldChars = 1024 * 1024;
    // A page reload or a disposed xterm can lose a callback. The background host also multiplexes
    // start replies with output, so its reader must not wait indefinitely for the UI thread.
    private const int RecoveryMs = 500;
    private static long _next;
    private readonly object _gate = new();
    private readonly Queue<long> _sent = new();
    private readonly StringBuilder _pending = new();
    private Timer? _timer;
    private bool _closed;

    public void Write(string data)
    {
        lock (_gate)
        {
            if (_closed)
            {
                return;
            }
            if (_sent.Count == 0)
            {
                Send(data);
                return;
            }
            _pending.Append(data);
            if (_pending.Length < BatchChars)
            {
                return;
            }
            if (_sent.Count < Window)
            {
                Flush(BatchChars);
                return;
            }
            if (_pending.Length < HeldChars)
            {
                return;
            }
            while (_sent.Count >= Window && !_closed)
            {
                if (!Monitor.Wait(_gate, RecoveryMs) && _sent.Count >= Window)
                {
                    _sent.Dequeue();
                }
            }
            // A slot is free, not the page caught up (Parsed sends all then): one batch more.
            Flush(BatchChars);
        }
    }

    private void Send(string data)
    {
        var sequence = Interlocked.Increment(ref _next);
        _sent.Enqueue(sequence);
        post(new ToPage.Output(id, data, sequence));
        if (_sent.Count == 1)
        {
            _timer ??= new Timer(Recover);
            _timer.Change(RecoveryMs, Timeout.Infinite);
        }
    }

    public void Parsed(long sequence)
    {
        lock (_gate)
        {
            if (!_sent.Contains(sequence))
            {
                return;
            }
            // xterm parses in order, so this also covers any missing earlier replies.
            while (_sent.Dequeue() != sequence) { }
            if (_sent.Count == 0)
            {
                Flush();
            }
            _timer?.Change(_sent.Count == 0 ? Timeout.Infinite : RecoveryMs, Timeout.Infinite);
            Monitor.PulseAll(_gate);
        }
    }

    private void Recover(object? state)
    {
        lock (_gate)
        {
            if (_closed || _sent.Count == 0)
            {
                return;
            }
            _sent.Dequeue();
            // No reply from the page: it may be stalled, so only one batch more goes, not all that's held.
            if (_sent.Count == 0)
            {
                Flush(BatchChars);
            }
            else
            {
                _timer?.Change(RecoveryMs, Timeout.Infinite);
            }
            Monitor.PulseAll(_gate);
        }
    }

    /// <summary>Sends what's pending, or the first <paramref name="most"/> characters of it.</summary>
    private void Flush(int most = int.MaxValue)
    {
        if (_pending.Length == 0)
        {
            return;
        }
        var length = Math.Min(most, _pending.Length);
        // A surrogate pair stays whole.
        if (length < _pending.Length && char.IsHighSurrogate(_pending[length - 1]))
        {
            length--;
        }
        var data = _pending.ToString(0, length);
        _pending.Remove(0, length);
        Send(data);
    }

    public void Dispose()
    {
        lock (_gate)
        {
            if (_closed)
            {
                return;
            }
            _closed = true;
            Flush();
            _timer?.Dispose();
            _sent.Clear();
            Monitor.PulseAll(_gate);
        }
    }
}
