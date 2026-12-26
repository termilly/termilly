using System.Text.Json.Nodes;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Phone;

namespace Termilly.Desktop.Features;

/// <summary>
/// The Chat views of the terminals here that show another computer's (<see cref="PcChat"/>): each asked for on its
/// terminal's connection, and again on a new one.
/// </summary>
/// <param name="sendTo">Sends a message on a terminal's connection; nothing while it has none.</param>
internal sealed class RemoteChats(Action<string, JsonObject> sendTo)
{
    private readonly Dictionary<string, FromPage.PcChat> _shown = [];
    /// <summary>Held while one is kept and asked for, so an older ask never goes out after a newer one.</summary>
    private readonly Lock _lock = new();

    /// <summary>A terminal's Chat view comes on, changes session or goes (no session).</summary>
    public void Show(FromPage.PcChat m)
    {
        lock (_lock)
        {
            if (string.IsNullOrEmpty(m.Session))
            {
                _shown.Remove(m.Tab);
            }
            else
            {
                _shown[m.Tab] = m;
            }
            Ask(m);
        }
    }

    /// <summary>The terminal has a new connection: the view that shows now, if any, is asked for on it.</summary>
    public void Connected(string tab)
    {
        lock (_lock)
        {
            if (_shown.TryGetValue(tab, out var chat))
            {
                Ask(chat);
            }
        }
    }

    /// <summary>The terminal here closed.</summary>
    public void Closed(string tab)
    {
        lock (_lock)
        {
            _shown.Remove(tab);
        }
    }

    private void Ask(FromPage.PcChat m) => sendTo(m.Tab, new JsonObject
    {
        [PcWire.Fields.Op] = PcChat.Op,
        [PcChat.Fields.Session] = m.Session,
        [PcChat.Fields.Agent] = m.Agent,
    });
}
