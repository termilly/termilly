using System.Text;
using Termilly.Desktop.Messaging;

namespace Termilly.Desktop.Features;

/// <summary>
/// Send the first keystroke straight through. While xterm is still parsing, combine subsequent PTY
/// reads into larger writes. A full window slows the reader, never the dispatcher handling replies.
/// </summary>
internal sealed class OutputWindow(string id, Action<ToPage.Output> post) : IDisposable
{
    internal const int BatchChars = 32 * 1024;
    internal const int Window = 4;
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
            while (_sent.Count >= Window && !_closed)
            {
                if (!Monitor.Wait(_gate, RecoveryMs) && _sent.Count >= Window)
                {
                    _sent.Dequeue();
                }
            }
            Flush();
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
            if (_sent.Count == 0)
            {
                Flush();
            }
            else
            {
                _timer?.Change(RecoveryMs, Timeout.Infinite);
            }
            Monitor.PulseAll(_gate);
        }
    }

    private void Flush()
    {
        if (_pending.Length == 0)
        {
            return;
        }
        var data = _pending.ToString();
        _pending.Clear();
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
