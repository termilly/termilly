using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// A whole session's lines, read once (js/chatearlier.js): the ones an agent had in a chat before another took over. The
/// session that runs is followed by <see cref="CompactFeed"/>.
/// </summary>
internal sealed class CompactSessions(PageChannel page, AgentSessionReaders sessions) : IMessageHandler
{
    public void Register(MessageRouter router) => router.On<FromPage.CompactSession>(m => Task.Run(() =>
        page.Post(new ToPage.CompactSessionLines(m.RequestId, Lines(sessions.Of(m.Agent)?.Compact, m.Session)))));

    /// <summary>The lines of a session; none when the agent's can't be read, or it has none.</summary>
    internal static IReadOnlyList<CompactLine> Lines(ICompactSource? source, string session)
    {
        using var opened = source?.Open(session);
        if (opened is null)
        {
            return [];
        }
        var log = new CompactLog();
        opened.Read(log);
        return log.All();
    }
}
