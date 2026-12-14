using Termilly.Desktop.Conversations;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Security;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// The search window's past conversations: searched and read from the index, which a search refreshes when it's been
/// a while, out of the page's way. While history is locked there are none: they hold what was said.
/// </summary>
internal sealed class ConversationsHandler(PageChannel page, Vault vault, ConversationIndex index, IOwnConversations own) : IMessageHandler
{
    public void Register(MessageRouter router)
    {
        router.On<FromPage.ConversationsSearch>(m => Task.Run(() => Search(m)));
        router.On<FromPage.ConversationRead>(m => Task.Run(() =>
            page.Post(new ToPage.ConversationTurns(m.RequestId, vault.IsLocked ? null : index.Find(m.Agent, m.Session)))));
        router.On<FromPage.ConversationOwn>(m =>
        {
            if (AgentKinds.All.Contains(m.Agent) && m.Session.Length > 0)
            {
                own.Add(m.Agent, m.Session);
            }
        });
    }

    private void Search(FromPage.ConversationsSearch m)
    {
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

    private void Refresh()
    {
        var wasReady = index.Ready;
        var changed = false;
        Storage.Try(() => changed = index.Refresh());
        if (changed || (!wasReady && index.Ready))
        {
            page.Post(new ToPage.ConversationsChanged());
        }
    }
}
