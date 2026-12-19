using System.Collections.Concurrent;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading.Channels;
using Termilly.Desktop.Features;
using Termilly.Desktop.Platform;
using Termilly.Desktop.Security;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Tests;

/// <summary>A paired computer's state connection (RemotePcsHandler), lost and made again.</summary>
public sealed class RemoteStateTests : IDisposable
{
    private static readonly TimeSpan Wait = TimeSpan.FromSeconds(5);
    private const string Laptop = "pc1";
    private readonly string _dir = Directory.CreateTempSubdirectory("termilly-remote-state-").FullName;

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    [Fact]
    public async Task A_computer_back_online_is_not_shown_with_what_it_had_before()
    {
        var store = new RemotePcStore(Vault.Open(_dir));
        store.Add(new RemotePc(Laptop, "Laptop", "127.0.0.1", "token", ""));
        using var connector = new Connector();
        var sink = new Sink();
        var page = new PageChannel(sink);
        using var watches = new RemoteWatches(page, store, null!, connector);
        using var handler = new RemotePcsHandler(page, store, null!, watches, connector) { RetryAfter = TimeSpan.FromMilliseconds(50) };
        handler.Start();

        var first = await connector.OtherAsync();
        await first.SendAsync(Encoding.UTF8.GetBytes("""{"type":"state","state":{"terminals":[{"id":"t1"}]}}"""), WebSocketMessageType.Text, true, CancellationToken.None);
        await sink.UntilAsync(pc => (bool)pc["online"]! && pc["state"] is not null);
        first.Abort();
        await sink.UntilAsync(pc => !(bool)pc["online"]!);

        // Back, with nothing said yet: t1 may be closed there by now.
        var back = await sink.UntilAsync(pc => (bool)pc["online"]!);
        Assert.Null(back["state"]);
    }

    /// <summary>The computers as the page is told them, in order.</summary>
    private sealed class Sink : IPageSink
    {
        private readonly Channel<JsonObject> _lists = Channel.CreateUnbounded<JsonObject>();

        public void Send(string json)
        {
            if (JsonNode.Parse(json) is JsonObject m && (string?)m["type"] == "pc:list")
            {
                _lists.Writer.TryWrite(m["items"]![0]!.AsObject());
            }
        }

        public async Task<JsonObject> UntilAsync(Func<JsonObject, bool> wanted)
        {
            using var wait = new CancellationTokenSource(Wait);
            while (true)
            {
                var pc = await _lists.Reader.ReadAsync(wait.Token);
                if (wanted(pc))
                {
                    return pc;
                }
            }
        }
    }

    /// <summary>Each connection goes to a WebSocket in this process: the other computer's end, for the test.</summary>
    private sealed class Connector : IPcConnector, IDisposable
    {
        private readonly Channel<WebSocket> _others = Channel.CreateUnbounded<WebSocket>();
        private readonly ConcurrentBag<IDisposable> _held = [];

        public async Task<WebSocket> ConnectAsync(RemotePc pc, CancellationToken cancel)
        {
            using var listener = new TcpListener(IPAddress.Loopback, 0);
            listener.Start();
            var client = new TcpClient();
            _held.Add(client);
            await client.ConnectAsync(IPAddress.Loopback, ((IPEndPoint)listener.LocalEndpoint).Port, cancel);
            var server = await listener.AcceptTcpClientAsync(cancel);
            _held.Add(server);
            _others.Writer.TryWrite(WebSocket.CreateFromStream(server.GetStream(), isServer: true, subProtocol: null, Timeout.InfiniteTimeSpan));
            return WebSocket.CreateFromStream(client.GetStream(), isServer: false, subProtocol: null, Timeout.InfiniteTimeSpan);
        }

        public Task<WebSocket> OtherAsync() => _others.Reader.ReadAsync().AsTask().WaitAsync(Wait);

        public void Dispose()
        {
            foreach (var held in _held)
            {
                held.Dispose();
            }
        }
    }
}
