using System.Net.WebSockets;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading.Channels;
using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Phone;

namespace Termilly.Desktop.Tests;

/// <summary>
/// A phone on a slow or stalled connection (Phone/PhoneLive.cs): what waits for it stays bounded and in order, it gets
/// what the terminal shows when it fell too far behind, and a connection that takes nothing is closed.
/// </summary>
public sealed class PhoneLiveStreamingTests
{
    private const string Pane = "t1";
    private const string Watch = """{"op":"watch","pane":"t1"}""";
    private const int SmallLimit = 10;
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(10);
    /// <summary>Several flushes of output (PhoneLive sends it every 40 ms).</summary>
    private static readonly TimeSpan SeveralFlushes = TimeSpan.FromMilliseconds(250);
    private static readonly TimeSpan ShortTimeout = TimeSpan.FromMilliseconds(200);
    private static readonly PhoneLive.Limits Roomy = PhoneLive.Limits.Default;

    [Fact]
    public async Task Output_printed_while_a_send_is_under_way_waits_as_one_message_in_order()
    {
        using var live = Live(Roomy);
        var phone = new SlowPhone();
        var run = await Watching(live, phone);

        phone.Stall();
        live.Output(Pane, "a");
        await phone.SendStarted();
        foreach (var piece in new[] { "b", "c", "d" })
        {
            live.Output(Pane, piece);
            await Task.Delay(SeveralFlushes);
        }
        Assert.Equal(1, phone.Waiting); // one message on its way, however much was printed since

        phone.Resume();
        Assert.Equal((PhoneLive.Kinds.Output, "a"), await phone.Next());
        Assert.Equal((PhoneLive.Kinds.Output, "bcd"), await phone.Next());
        await End(phone, run);
    }

    [Fact]
    public async Task A_phone_too_far_behind_gets_the_screen_then_output_from_there()
    {
        using var live = Live(new PhoneLive.Limits(SmallLimit, Patience));
        var phone = new SlowPhone();
        var run = await Watching(live, phone);

        phone.Stall();
        live.Output(Pane, "a");
        await phone.SendStarted();
        live.Output(Pane, new string('x', SmallLimit));
        live.Output(Pane, "y"); // past the limit: what waited is dropped
        live.Output(Pane, "z");
        live.Screen = _ => Task.FromResult("fresh");

        phone.Resume();
        Assert.Equal((PhoneLive.Kinds.Output, "a"), await phone.Next());
        Assert.Equal((PhoneLive.Kinds.Screen, "fresh"), await phone.Next());
        live.Output(Pane, "after");
        Assert.Equal((PhoneLive.Kinds.Output, "after"), await phone.Next());
        await End(phone, run);
    }

    [Fact]
    public async Task Output_past_the_limit_while_the_screen_is_sent_brings_the_screen_again()
    {
        using var live = Live(new PhoneLive.Limits(SmallLimit, Patience));
        var phone = new SlowPhone();
        var run = live.RunAsync(phone, "device", "127.0.0.1", CancellationToken.None);
        Assert.Equal(PhoneLive.Kinds.State, (await phone.Next()).Kind);

        phone.Stall();
        phone.Says(Watch);
        await phone.SendStarted(); // the screen, not taken yet
        live.Output(Pane, new string('x', SmallLimit + 1));
        live.Screen = _ => Task.FromResult("fresh");

        phone.Resume();
        Assert.Equal((PhoneLive.Kinds.Screen, "screen"), await phone.Next());
        Assert.Equal((PhoneLive.Kinds.Screen, "fresh"), await phone.Next());
        await End(phone, run);
    }

    [Fact]
    public async Task States_set_while_one_waits_go_as_the_newest_alone()
    {
        using var live = Live(Roomy);
        var phone = new SlowPhone();
        var run = await Watching(live, phone);

        phone.Stall();
        live.SetState("""{"n":1}""");
        await phone.SendStarted();
        live.SetState("""{"n":2}""");
        live.SetState("""{"n":3}""");
        live.SetState("""{"n":4}""");

        phone.Resume();
        Assert.Equal(1, (int)(await phone.NextJson())["state"]!["n"]!);
        Assert.Equal(4, (int)(await phone.NextJson())["state"]!["n"]!);
        phone.Says("""{"op":"refresh"}""");
        Assert.Equal(PhoneLive.Kinds.Screen, (await phone.Next()).Kind); // no state 2 or 3 came before it
        await End(phone, run);
    }

    [Fact]
    public async Task A_connection_that_takes_nothing_is_closed()
    {
        using var live = Live(new PhoneLive.Limits(SmallLimit, ShortTimeout));
        var phone = new SlowPhone();
        var run = await Watching(live, phone);

        phone.Stall();
        live.Output(Pane, "a");

        await run.WaitAsync(Patience);
        Assert.Equal(WebSocketState.Aborted, phone.State);
        Assert.Equal(0, live.Count);
    }

    [Fact]
    public async Task Disposing_ends_a_stalled_phone_and_takes_no_more()
    {
        var live = Live(Roomy);
        var phone = new SlowPhone();
        var run = await Watching(live, phone);
        phone.Stall();
        live.Output(Pane, "a");
        await phone.SendStarted();

        live.Dispose();
        live.Dispose();

        await run.WaitAsync(Patience);
        Assert.Equal(0, live.Count);
        live.Output(Pane, "b");
        live.SetState("{}");
        var late = new SlowPhone();
        await live.RunAsync(late, "device", "127.0.0.1", CancellationToken.None).WaitAsync(Patience);
        Assert.Equal(WebSocketState.Aborted, late.State);
        Assert.Equal(0, late.Waiting);
    }

    private static PhoneLive Live(PhoneLive.Limits limits) => new(limits) { Screen = _ => Task.FromResult("screen") };

    /// <summary>A connected phone that watches the terminal and has its screen: output follows.</summary>
    private static async Task<Task> Watching(PhoneLive live, SlowPhone phone)
    {
        var run = live.RunAsync(phone, "device", "127.0.0.1", CancellationToken.None);
        Assert.Equal(PhoneLive.Kinds.State, (await phone.Next()).Kind);
        phone.Says(Watch);
        Assert.Equal((PhoneLive.Kinds.Screen, "screen"), await phone.Next());
        return run;
    }

    private static async Task End(SlowPhone phone, Task run)
    {
        phone.Abort();
        await run.WaitAsync(Patience);
    }

    /// <summary>A phone's end of the connection, in memory: it can stop taking what it's sent, as a stalled network does.</summary>
    /// <summary>What a followed session's end looks like to the test.</summary>
    private sealed class Followed : IDisposable
    {
        public bool Ended { get; private set; }

        public void Dispose() => Ended = true;
    }

    private const string AskChat = """{"op":"chat","pane":"t1","session":"s1","agent":"claude"}""";

    private static ToPage.CompactLines ChatLine(string pane, string session, string text) =>
        new(pane, session, [new CompactLine("k1", CompactKinds.Reply, text)], true);

    [Fact]
    public async Task A_computer_gets_the_chat_of_the_terminal_it_watches_until_it_asks_for_none()
    {
        using var live = Live(Roomy);
        var followed = new Followed();
        live.Chat = async (pane, session, agent, send) =>
        {
            await send(ChatLine(pane, session, agent));
            return followed;
        };
        var phone = new SlowPhone();
        var run = await Watching(live, phone);

        phone.Says(AskChat);
        var got = PcChat.Read("here", await phone.NextJson())!;
        Assert.Equal(("here", "s1", true, "claude"), (got.Id, got.Session, got.Reset, got.Lines.Single().Text));
        Assert.False(followed.Ended);

        phone.Says("""{"op":"chat","pane":"t1"}""");
        phone.Says("""{"op":"refresh","pane":"t1"}"""); // answered after it
        await phone.NextJson();
        Assert.True(followed.Ended);
        await End(phone, run);
    }

    [Fact]
    public async Task A_chat_ends_with_the_connection()
    {
        using var live = Live(Roomy);
        var followed = new Followed();
        live.Chat = async (pane, session, agent, send) =>
        {
            await send(ChatLine(pane, session, agent));
            return followed;
        };
        var phone = new SlowPhone();
        var run = await Watching(live, phone);
        phone.Says(AskChat);
        await phone.NextJson();
        await End(phone, run);
        Assert.True(followed.Ended);
    }

    [Fact]
    public async Task A_chat_of_a_terminal_it_doesnt_watch_isnt_followed()
    {
        using var live = Live(Roomy);
        var asked = false;
        live.Chat = (_, _, _, _) =>
        {
            asked = true;
            return Task.FromResult<IDisposable?>(null);
        };
        var phone = new SlowPhone();
        var run = await Watching(live, phone);
        phone.Says("""{"op":"chat","pane":"t2","session":"s1","agent":"claude"}""");
        phone.Says("""{"op":"refresh","pane":"t1"}""");
        await phone.NextJson();
        Assert.False(asked);
        await End(phone, run);
    }

    private sealed class SlowPhone : WebSocket
    {
        private readonly Channel<string> _said = Channel.CreateUnbounded<string>();
        private readonly Channel<string> _got = Channel.CreateUnbounded<string>();
        private readonly CancellationTokenSource _aborted = new();
        private readonly SemaphoreSlim _sendStarted = new(0);
        private readonly Lock _stallLock = new();
        private TaskCompletionSource _taking = Done();
        private int _waiting;
        private WebSocketState _state = WebSocketState.Open;

        /// <summary>The sends that began and weren't taken yet.</summary>
        public int Waiting => Volatile.Read(ref _waiting);

        public override WebSocketCloseStatus? CloseStatus => null;
        public override string? CloseStatusDescription => null;
        public override WebSocketState State => _state;
        public override string? SubProtocol => null;

        public void Stall()
        {
            lock (_stallLock)
            {
                _taking = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            }
            while (_sendStarted.Wait(0))
            {
                // the sends taken before the stall don't count as begun after it
            }
        }

        public void Resume()
        {
            lock (_stallLock)
            {
                _taking.TrySetResult();
            }
        }

        /// <summary>The phone sends this.</summary>
        public void Says(string text) => Assert.True(_said.Writer.TryWrite(text));

        /// <summary>Waits until a send to the phone began (taken or not).</summary>
        public async Task SendStarted() => Assert.True(await _sendStarted.WaitAsync(Patience));

        /// <summary>The next message the phone took: its type and its data.</summary>
        public async Task<(string Kind, string? Data)> Next()
        {
            var message = await NextJson();
            return ((string)message["type"]!, (string?)message["data"]);
        }

        public async Task<JsonObject> NextJson()
        {
            using var patience = new CancellationTokenSource(Patience);
            return (JsonObject)JsonNode.Parse(await _got.Reader.ReadAsync(patience.Token))!;
        }

        public override async Task SendAsync(ArraySegment<byte> buffer, WebSocketMessageType messageType, bool endOfMessage, CancellationToken cancellationToken)
        {
            if (_state != WebSocketState.Open)
            {
                throw new WebSocketException(WebSocketError.InvalidState);
            }
            Task taking;
            lock (_stallLock)
            {
                taking = _taking.Task;
            }
            Interlocked.Increment(ref _waiting);
            _sendStarted.Release();
            try
            {
                using var stop = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, _aborted.Token);
                await taking.WaitAsync(stop.Token);
            }
            finally
            {
                Interlocked.Decrement(ref _waiting);
            }
            Assert.True(_got.Writer.TryWrite(Encoding.UTF8.GetString(buffer)));
        }

        public override async Task<WebSocketReceiveResult> ReceiveAsync(ArraySegment<byte> buffer, CancellationToken cancellationToken)
        {
            using var stop = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, _aborted.Token);
            var bytes = Encoding.UTF8.GetBytes(await _said.Reader.ReadAsync(stop.Token));
            bytes.CopyTo(buffer.AsSpan());
            return new WebSocketReceiveResult(bytes.Length, WebSocketMessageType.Text, true);
        }

        public override void Abort()
        {
            _state = WebSocketState.Aborted;
            _aborted.Cancel();
        }

        public override Task CloseAsync(WebSocketCloseStatus closeStatus, string? statusDescription, CancellationToken cancellationToken) => CloseOutputAsync(closeStatus, statusDescription, cancellationToken);

        public override Task CloseOutputAsync(WebSocketCloseStatus closeStatus, string? statusDescription, CancellationToken cancellationToken)
        {
            Abort();
            return Task.CompletedTask;
        }

        public override void Dispose()
        {
        }

        private static TaskCompletionSource Done()
        {
            var done = new TaskCompletionSource();
            done.SetResult();
            return done;
        }
    }
}
