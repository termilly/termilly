using System.Text.Json.Nodes;

namespace Termilly.Desktop.Features;

/// <summary>
/// The answer awaited from another computer to what was asked of it there (open, close), one ask at a time. Each ask
/// carries an id the computer sends back with its answer, so the late answer to an ask that timed out is never taken
/// for the next one's. A computer too old to send the id back answers in order: as many unlabelled answers as asks
/// that timed out are still due, and those are dropped.
/// </summary>
internal sealed class ManageAnswers
{
    private readonly Lock _lock = new();
    private string? _ask;
    private TaskCompletionSource<JsonObject>? _answer;
    private int _lateDue;

    /// <summary>
    /// The answering side (Features/Phone.cs): its answer with the asker's id for the ask, when it gave one.
    /// </summary>
    public static JsonObject WithAsk(JsonObject answer, JsonObject asked)
    {
        if (asked[PcWire.Fields.Ask].AsText() is { } ask)
        {
            answer[PcWire.Fields.Ask] = ask;
        }
        return answer;
    }

    /// <summary>Waits for the answer to <paramref name="ask"/>, the id sent with it.</summary>
    public Task<JsonObject> Expect(string ask)
    {
        var answer = new TaskCompletionSource<JsonObject>(TaskCreationOptions.RunContinuationsAsynchronously);
        lock (_lock)
        {
            _ask = ask;
            _answer = answer;
        }
        return answer.Task;
    }

    /// <summary>
    /// The ask is over: answered, or given up on. One given up on after it was sent still has an answer to come, which is
    /// then dropped.
    /// </summary>
    /// <param name="ask">The ask's id.</param>
    /// <param name="sent">Whether it reached the connection (one that didn't gets no answer).</param>
    public void Done(string ask, bool sent)
    {
        lock (_lock)
        {
            if (_ask != ask)
            {
                return;
            }
            if (sent && _answer?.Task.IsCompleted == false)
            {
                _lateDue++;
            }
            _ask = null;
            _answer = null;
        }
    }

    /// <summary>A new connection: no answer from the one before can come on it.</summary>
    public void Connected()
    {
        lock (_lock)
        {
            _lateDue = 0;
        }
    }

    /// <summary>
    /// An answer came on the state connection: it's the awaited one when it names its ask, or, unlabelled, when no
    /// answer to an earlier ask is still due.
    /// </summary>
    /// <returns>Whether it was the awaited answer.</returns>
    public bool Received(JsonObject answer)
    {
        var ask = answer[PcWire.Fields.Ask].AsText();
        lock (_lock)
        {
            if (ask is null && _lateDue > 0)
            {
                _lateDue--;
                return false;
            }
            if (_answer is null || (ask is not null && ask != _ask))
            {
                return false;
            }
            return _answer.TrySetResult(answer);
        }
    }
}
