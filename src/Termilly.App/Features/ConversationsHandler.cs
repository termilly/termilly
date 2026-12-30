using Termilly.Desktop.Conversations;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Security;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// The search window's past conversations: searched and read from the index, which a search refreshes when it's been
/// a while, out of the page's way. While history is locked there are none: they hold what was said.
/// </summary>
internal sealed class ConversationsHandler(
    PageChannel page, Vault vault, ConversationIndex index, IOwnConversations own, IConversationSteps steps, IConversationPreviews previews) : IMessageHandler
{
    /// <summary>The preview shows this many turns at most.</summary>
    public const int MostTurns = 50;

    /// <summary>The newest search asked: one typed over before it ran isn't worth running.</summary>
    private long _latest;

    /// <summary>1 while closed conversations wait to hear that the transcripts were looked at, whoever looks.</summary>
    private int _closedWaits;

    public void Register(MessageRouter router)
    {
        router.On<FromPage.ConversationsSearch>(m =>
        {
            var asked = Interlocked.Increment(ref _latest);
            Task.Run(() => Search(m, asked));
        });
        router.On<FromPage.ConversationsClosed>(m => Task.Run(() => Closed(m)));
        router.On<FromPage.ConversationRead>(m => Task.Run(() => Read(m)));
        router.On<FromPage.ConversationStepsRead>(m => Task.Run(() => Steps(m)));
        router.On<FromPage.ConversationPreviewRead>(m => Task.Run(() => Preview(m)));
        router.On<FromPage.ConversationOwn>(m =>
        {
            if (AgentKinds.All.Contains(m.Agent) && m.Session.Length > 0)
            {
                own.Add(m.Agent, m.Session);
            }
        });
    }

    private void Read(FromPage.ConversationRead m)
    {
        if (vault.IsLocked || index.Find(m.Agent, m.Session) is not { } c)
        {
            page.Post(new ToPage.ConversationTurns(m.RequestId, null, 0, 0));
            return;
        }
        var from = Math.Clamp(m.From, 0, c.Turns.Count);
        var count = Math.Clamp(m.Count, 0, MostTurns);
        page.Post(new ToPage.ConversationTurns(m.RequestId, c.Turns.Skip(from).Take(count).ToArray(), from, c.Turns.Count));
    }

    private void Steps(FromPage.ConversationStepsRead m) =>
        page.Post(new ToPage.ConversationStepsFound(m.RequestId, vault.IsLocked || m.Of is null ? null : m.Talk ? steps.ReadTalk(m.Of) : steps.Read(m.Of)));

    private void Preview(FromPage.ConversationPreviewRead m) =>
        page.Post(new ToPage.ConversationPreviewFound(m.RequestId, vault.IsLocked || m.Of is null ? null : previews.Read(m.Of, m.Repo)));

    private void Search(FromPage.ConversationsSearch m, long asked)
    {
        if (asked != Interlocked.Read(ref _latest))
        {
            page.Post(new ToPage.ConversationsFound(m.RequestId, new ConversationResults([], 0), index.Ready));
            return;
        }
        index.SawFolder(m.Query?.Here);
        if (vault.IsLocked)
        {
            page.Post(new ToPage.ConversationsFound(m.RequestId, new ConversationResults([], 0), Ready: true));
            return;
        }
        if (!index.Fresh)
        {
            _ = Task.Run(Refresh);
        }
        page.Post(new ToPage.ConversationsFound(m.RequestId, index.Search(m.Query ?? new ConversationQuery()), index.Ready));
    }

    private void Closed(FromPage.ConversationsClosed m)
    {
        if (vault.IsLocked)
        {
            page.Post(new ToPage.ConversationsOfClosed(m.RequestId, [], Ready: false));
            return;
        }
        // Every folder is noted: one new to the index is looked in before a conversation counts as missing.
        var newFolders = (m.Folders ?? []).Count(index.SawFolder);
        var fresh = index.Fresh && newFolders == 0;
        page.Post(new ToPage.ConversationsOfClosed(m.RequestId, index.Closed(m.Sessions ?? [], m.Text), index.Ready && fresh));
        if (!fresh)
        {
            Interlocked.Exchange(ref _closedWaits, 1);
            Refresh();
        }
    }

    /// <summary>
    /// Looks at the transcripts and tells the page when they changed; also when they didn't while closed conversations
    /// wait, as only then is one not found really missing. With another look running this does nothing: that one tells.
    /// </summary>
    private void Refresh()
    {
        var wasReady = index.Ready;
        var changed = false;
        // A first read lists them as they're read, rather than all at once at the end.
        Action? readSome = wasReady ? null : () => page.Post(new ToPage.ConversationsChanged(StillReading: true));
        Storage.Try(() => changed = index.Refresh(readSome));
        var closedWait = index.Fresh && Interlocked.Exchange(ref _closedWaits, 0) == 1;
        if (changed || (!wasReady && index.Ready) || closedWait)
        {
            page.Post(new ToPage.ConversationsChanged());
        }
    }
}
