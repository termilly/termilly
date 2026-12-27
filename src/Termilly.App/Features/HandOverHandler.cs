using System.ComponentModel;
using System.IO;
using Termilly.Desktop.Conversations;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Security;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// Answers the page for a chat that is copied or handed to another agent: what was said in it, as it is now, and copies
/// the agent's own command can't make. Out of the page's way, as it reads files and may run an agent's program.
/// </summary>
internal sealed class HandOverHandler(
    PageChannel page, Vault vault, ICurrentConversations conversations, IEnumerable<IConversationCopier> copiers) : IMessageHandler
{
    private const string Locked = "History is locked.";

    /// <summary>The most of the newest prompts the page may ask for.</summary>
    private const int MostPrompts = 50;

    public void Register(MessageRouter router)
    {
        router.On<FromPage.HandOverRecent>(m => Task.Run(() => Recent(m)));
        router.On<FromPage.HandOverPart>(m => Task.Run(() => Part(m)));
        router.On<FromPage.ConversationCopy>(m => Task.Run(() => Copy(m)));
    }

    private void Recent(FromPage.HandOverRecent m)
    {
        if (vault.IsLocked)
        {
            page.Post(new ToPage.HandOverRecentTurns(m.RequestId, [], 0, Locked));
            return;
        }
        var turns = conversations.Read(m.Agent, m.Session, m.Folder)?.Turns ?? [];
        page.Post(new ToPage.HandOverRecentTurns(m.RequestId, ConversationText.Recent(turns, Math.Clamp(m.Prompts, 1, MostPrompts)), turns.Count, null));
    }

    private void Part(FromPage.HandOverPart m)
    {
        if (vault.IsLocked)
        {
            page.Post(new ToPage.HandOverPartText(m.RequestId, "", 0, Locked));
            return;
        }
        var parts = ConversationText.Parts(conversations.Read(m.Agent, m.Session, m.Folder)?.Turns ?? [], m.Turns);
        page.Post(new ToPage.HandOverPartText(m.RequestId, parts.ElementAtOrDefault(m.Part - 1) ?? "", parts.Count, null));
    }

    private void Copy(FromPage.ConversationCopy m)
    {
        if (copiers.FirstOrDefault(c => c.Agent == m.Agent) is not { } copier)
        {
            page.Post(new ToPage.ConversationCopied(m.RequestId, null, $"{m.Agent} can’t copy a conversation."));
            return;
        }
        try
        {
            page.Post(new ToPage.ConversationCopied(m.RequestId, copier.Copy(new CopyRequest(m.Session, m.Folder, m.Before)), null));
        }
        catch (Exception e) when (Storage.IsFileError(e) || e is NotSupportedException or Win32Exception)
        {
            page.Post(new ToPage.ConversationCopied(m.RequestId, null, e.Message));
        }
    }
}
