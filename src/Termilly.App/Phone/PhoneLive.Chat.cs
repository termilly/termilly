using System.Net.WebSockets;
using System.Text.Json.Nodes;
using Termilly.Desktop.Messaging;

namespace Termilly.Desktop.Phone;

/// <summary>The Chat view of the terminal another Termilly computer watches (<see cref="PcChat"/>).</summary>
internal sealed partial class PhoneLive
{
    /// <summary>
    /// Follows a terminal's agent session (its terminal, the session, the agent's kind) and hands over its lines, until
    /// what it returns is disposed; null when it may not be followed.
    /// </summary>
    public Func<string, string, string, Func<ToPage.CompactLines, Task>, Task<IDisposable?>>? Chat { get; set; }

    /// <summary>The computer asks for a session of the terminal it watches, or (no session) for none any more.</summary>
    private async Task ChatAsync(WebSocket socket, Phone phone, JsonObject message)
    {
        EndChat(phone);
        if (Chat is { } chat && phone.Watching is { } pane && message[PaneField].AsText() == pane
            && message[PcChat.Fields.Session].AsText() is { Length: > 0 } session && message[PcChat.Fields.Agent].AsText() is { } agent)
        {
            // Its messages are taken one at a time: nothing ends or replaces this one while it opens.
            phone.Chat = await chat(pane, session, agent, lines => SendAsync(socket, PcChat.Message(lines).ToJsonString())).ConfigureAwait(false);
        }
    }

    /// <summary>It stopped watching the terminal, or went away.</summary>
    private static void EndChat(Phone phone)
    {
        phone.Chat?.Dispose();
        phone.Chat = null;
    }
}
