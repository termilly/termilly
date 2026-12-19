using System.Net.WebSockets;
using System.Text.Json.Nodes;

namespace Termilly.Desktop.Phone;

/// <summary>A watched terminal's output to its phones: kept while a phone is behind, sent a few times a second.</summary>
internal sealed partial class PhoneLive
{
    /// <summary>A terminal printed something: it goes to the phones watching it with the next flush.</summary>
    public void Output(string pane, string data)
    {
        if (_disposed)
        {
            return;
        }
        foreach (var phone in _phones.Values)
        {
            if (phone.Watching == pane)
            {
                Keep(phone, data);
            }
        }
    }

    /// <summary>Keeps output for a phone until it can go; past the limit it's dropped, for the screen instead.</summary>
    private void Keep(Phone phone, string data)
    {
        lock (phone.Pending)
        {
            if (phone.Behind)
            {
                return;
            }
            if (phone.Pending.Length + data.Length > _limits.MaxPending)
            {
                phone.Pending.Clear();
                phone.Behind = true;
                return;
            }
            phone.Pending.Append(data);
        }
    }

    private void Flush()
    {
        if (_disposed)
        {
            return;
        }
        foreach (var (socket, phone) in _phones)
        {
            if (!phone.Ready || phone.Watching is not { } pane)
            {
                continue;
            }
            string? data = null; // none: it is behind, and gets the screen
            lock (phone.Pending)
            {
                if (phone.Sending || (!phone.Behind && phone.Pending.Length == 0))
                {
                    continue;
                }
                if (!phone.Behind)
                {
                    data = phone.Pending.ToString();
                    phone.Pending.Clear();
                }
                phone.Sending = true;
            }
            _ = StreamAsync(socket, phone, pane, data);
        }
    }

    /// <summary>Sends a phone its terminal's new output, or (no data: it fell behind) what the terminal shows now.</summary>
    private async Task StreamAsync(WebSocket socket, Phone phone, string pane, string? data)
    {
        try
        {
            if (data is null)
            {
                await SendScreenAsync(socket, phone, pane).ConfigureAwait(false);
            }
            else
            {
                await SendAsync(socket, new JsonObject { [TypeField] = Kinds.Output, [PaneField] = pane, [DataField] = data }.ToJsonString()).ConfigureAwait(false);
            }
        }
        catch (Exception e) when (e is not OutOfMemoryException)
        {
            CrashLog.Caught(e); // a bug: written down, as nothing awaits this
        }
        finally
        {
            lock (phone.Pending)
            {
                phone.Sending = false;
            }
        }
    }
}
