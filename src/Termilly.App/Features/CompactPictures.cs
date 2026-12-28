using System.IO;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// The pictures sent with a prompt, for the Chat view (js/chatpictures.js): each read from the agent's session when the
/// view shows it, on this computer, over ssh for an SSH terminal, or from the paired computer whose terminal it is.
/// </summary>
internal sealed class CompactPictures(PageChannel page, AgentSessionReaders sessions, TerminalSessions terminals, IProgramStarter programs, RemoteWatches remote, RemotePcFiles ask) : IMessageHandler
{
    public void Register(MessageRouter router) => router.On<FromPage.CompactPicture>(async m =>
    {
        var picture = remote.Shown(m.Id) is { } there ? await OnComputerAsync(there, m).ConfigureAwait(false) : await HereAsync(m).ConfigureAwait(false);
        page.Post(new ToPage.CompactPictureRead(m.RequestId, picture?.Data, picture?.MediaType));
    });

    private async Task<SessionPicture?> HereAsync(FromPage.CompactPicture m) =>
        CompactFeed.SourceOf(sessions, SshServer.Of(terminals.ProfileOf(m.Id)), m.Agent, programs) is { } source
            ? (await source.PicturesAsync(m.Session, m.Key).ConfigureAwait(false))?.ElementAtOrDefault(m.Index) : null;

    private async Task<SessionPicture?> OnComputerAsync(string terminal, FromPage.CompactPicture m)
    {
        try
        {
            return Phone.PcPictures.Read(await ask.AskAsync(terminal, Phone.PcPictures.Path, Phone.PcPictures.Ask(m.Session, m.Agent, m.Key, m.Index)).ConfigureAwait(false));
        }
        catch (IOException)
        {
            return null; // it can't be reached, or doesn't have it any more: the picture stays a glyph
        }
    }
}
