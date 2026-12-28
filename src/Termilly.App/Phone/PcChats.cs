using System.Text.Json;
using System.Text.Json.Nodes;
using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Phone;

/// <summary>
/// The Chat view of a terminal that another Termilly computer shows (js/remotepc.js), on the live connection it watches
/// the terminal with: it asks for an agent session of that terminal (<see cref="Op"/>), and gets its lines here, then
/// what's new or changed (<see cref="Message"/>), as this PC's own Chat view does.
/// </summary>
internal static class PcChat
{
    /// <summary>What's asked ("op"), and what the lines come as ("type").</summary>
    public const string Op = "chat";

    /// <summary>The fields of the ask and of the lines, besides the terminal's own ("pane").</summary>
    public static class Fields
    {
        /// <summary>The agent's session; none ends the view.</summary>
        public const string Session = "session";
        public const string Agent = "agent";
        public const string Lines = "lines";
        public const string Reset = "reset";
        public const string Earlier = "earlier";
    }

    /// <summary>The lines as they go to the other computer.</summary>
    public static JsonObject Message(ToPage.CompactLines lines) => new()
    {
        [PcWire.Fields.Type] = Op,
        [PcWire.Fields.Pane] = lines.Id,
        [Fields.Session] = lines.Session,
        [Fields.Reset] = lines.Reset,
        [Fields.Lines] = JsonSerializer.SerializeToNode(lines.Lines, PageChannel.Json),
    };

    /// <summary>The lines another computer sent, for the terminal here that shows them; null when they don't read.</summary>
    public static ToPage.CompactLines? Read(string tab, JsonObject message)
    {
        try
        {
            return message[Fields.Session].AsText() is { } session && message[Fields.Lines].Deserialize<List<CompactLine>>(PageChannel.Json) is { } lines
                ? new(tab, session, lines, message[Fields.Reset].AsBool() == true) : null;
        }
        catch (JsonException)
        {
            return null; // a Termilly whose lines are others: its Chat view stays empty
        }
    }
}

/// <summary>
/// This computer's side of <see cref="PcChat"/>: follows a session for another computer while Settings › Remote ›
/// Prompt history lets it see what was asked. Only a session this terminal's agent had: a computer can't name any other.
/// </summary>
internal sealed class PcChats(PageApi api, ISettingsStore settings, AgentSessionReaders sessions, TerminalSessions terminals, IProgramStarter programs)
{
    /// <summary>Starts following; disposed, it ends. Null when it isn't allowed, or the terminal has no such session.</summary>
    /// <param name="send">Sends the other computer the lines; the next are read only once they're gone.</param>
    public async Task<IDisposable?> OpenAsync(string pane, string session, string agent, Func<ToPage.CompactLines, Task> send)
    {
        if (!settings.Current.Phone.SharePrompts || await EarlierAsync(pane, session).ConfigureAwait(false) is not { } earlier)
        {
            return null;
        }
        return Follow(pane, session, agent, lines => settings.Current.Phone.SharePrompts ? send(WithEarlier(lines, earlier)) : Task.CompletedTask,
            (id, kind) => CompactFeed.SourceOf(sessions, SshServer.Of(terminals.ProfileOf(id)), kind, programs), work => new TimerRepeating(work));
    }

    /// <summary>
    /// Follows a session at the pace of the connection: while lines are on their way nothing is read, so what changes
    /// meanwhile goes as one message, not one more waiting for each read.
    /// </summary>
    internal static CompactFeed Follow(string pane, string session, string agent, Func<ToPage.CompactLines, Task> send,
        Func<string, string, ICompactSource?> sources, Func<Action, IRepeating> repeat)
    {
        var sending = Task.CompletedTask;
        var feed = new CompactFeed(lines => Volatile.Write(ref sending, send(lines)), sources, work => repeat(() =>
        {
            if (Volatile.Read(ref sending).IsCompleted)
            {
                work();
            }
        }));
        feed.Watch(new FromPage.CompactWatch(pane, session, agent));
        return feed;
    }

    internal static ToPage.CompactLines WithEarlier(ToPage.CompactLines lines, IReadOnlyList<CompactLine> earlier) =>
        !lines.Reset || earlier.Count == 0 ? lines :
            lines with { Lines = earlier.Concat(lines.Lines).TakeLast(CompactLimits.MaxLines).ToList() };

    internal sealed record EarlierTalk(string Agent, string Session, long? Since);

    /// <summary>Only the owning page names earlier sessions. As in chatearlier.js, skip a copied chat's inherited part.</summary>
    internal static IEnumerable<CompactLine> EarlierLines(EarlierTalk talk, IReadOnlyList<CompactLine> lines) =>
        lines.SkipWhile(line => talk.Since is { } since && !(line.At >= since))
            .Select(line => line with { Key = EarlierPrefix(talk) + line.Key, Done = true });

    /// <summary>
    /// A picture of a prompt this terminal's Chat view shows there; null when it isn't allowed, the terminal has no such
    /// session, or the picture is gone.
    /// </summary>
    public async Task<SessionPicture?> PictureAsync(string pane, string session, string agent, string key, int index)
    {
        if (!settings.Current.Phone.SharePrompts || await SessionsAsync(pane, session).ConfigureAwait(false) is not { } had)
        {
            return null;
        }
        // An earlier agent's line says whose it is.
        var talk = had.Talks.FirstOrDefault(t => key.StartsWith(EarlierPrefix(t), StringComparison.Ordinal)) ?? new EarlierTalk(agent, session, null);
        var own = talk.Session == session ? key : key[EarlierPrefix(talk).Length..];
        var source = CompactFeed.SourceOf(sessions, SshServer.Of(terminals.ProfileOf(pane)), talk.Agent, programs);
        return source is null ? null : (await source.PicturesAsync(talk.Session, own).ConfigureAwait(false))?.ElementAtOrDefault(index);
    }

    private static string EarlierPrefix(EarlierTalk talk) => $"earlier:{talk.Session}:";

    /// <summary>The lines of the agents before; null when this terminal never had the session.</summary>
    private async Task<List<CompactLine>?> EarlierAsync(string pane, string session) =>
        await SessionsAsync(pane, session).ConfigureAwait(false) is not { } had ? null
            : had.Talks.SelectMany(t => EarlierLines(t, CompactSessions.Lines(sessions.Of(t.Agent)?.Compact, t.Session))).TakeLast(CompactLimits.MaxLines).ToList();

    /// <summary>The conversations a terminal's agents had before its session.</summary>
    private sealed record Had(IReadOnlyList<EarlierTalk> Talks);

    /// <summary>Null when this terminal never had the requested session, empty when it has no earlier conversations.</summary>
    private async Task<Had?> SessionsAsync(string pane, string session)
    {
        try
        {
            var args = new JsonObject { [PcPrompts.Fields.Pane] = pane, [PcChat.Fields.Session] = session };
            var found = await api.AskPageAsync(ToPage.Calls.PcSessions, new JsonObject { [PageApi.CallFields.Args] = args }).ConfigureAwait(false);
            if (found?[PcPrompts.Fields.Found].AsBool() != true || found[PcPrompts.Fields.Sessions] is not JsonArray known || !known.Any(s => s.AsText() == session))
            {
                return null;
            }
            var talks = found[PcChat.Fields.Earlier]?.Deserialize<List<EarlierTalk>>(PageChannel.Json) ?? [];
            return new Had(talks.Where(t => t.Session != session && known.Any(s => s.AsText() == t.Session)).ToList());
        }
        catch (Exception e) when (e is InvalidOperationException or JsonException)
        {
            return null; // the window didn't answer
        }
    }
}
