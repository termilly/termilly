using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// A repository's own agent guides for the page (RepoGuides.cs, js/guides.js): read each time they're asked for (an
/// agent starting, Settings opening), so a git pull or an editor's change counts from the next agent; written in order.
/// </summary>
internal sealed class RepoGuidesHandler(PageChannel page) : IMessageHandler
{
    public void Register(MessageRouter router)
    {
        router.On<FromPage.RepoGuidesAsk>(m => Task.Run(() => page.Post(RepoGuides.Read(m.RequestId, m.Folder ?? ""))));
        router.On<FromPage.RepoGuidesSave>(m => _saves.Add(m));
    }

    /// <summary>One save at a time, in the order they came: typing saves often, and the last text must win.</summary>
    private readonly InOrder<FromPage.RepoGuidesSave> _saves = new(m =>
    {
        string? error = null;
        try
        {
            RepoGuides.Write(m.Root ?? "", m.Kind ?? "", m.Text ?? "");
        }
        catch (Exception e) when (Storage.IsFileError(e) || e is ArgumentException)
        {
            error = e.Message;
        }
        page.Post(new ToPage.RepoGuidesSaved(m.RequestId, error));
    });
}
