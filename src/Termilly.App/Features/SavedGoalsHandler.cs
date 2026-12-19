using System.IO;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;
using Termilly.Desktop.Teams;

namespace Termilly.Desktop.Features;

/// <summary>Saved goals' page messages: the list on request and after every change, and whether a write went through.</summary>
internal sealed class SavedGoalsHandler(PageChannel page, ISavedGoals goals) : IMessageHandler
{
    private const string NoGoal = "No goal to save.";

    public void Register(MessageRouter router)
    {
        router.On<FromPage.SavedGoalsLoad>(_ => SendState());
        router.On<FromPage.SavedGoalSave>(m => Write(m.RequestId, () => goals.Save(m.Goal ?? throw new TeamRuleException(NoGoal))));
        router.On<FromPage.SavedGoalRename>(m => Write(m.RequestId, () => goals.Rename(m.Id, m.Name)));
        router.On<FromPage.SavedGoalDelete>(m => Write(m.RequestId, () => goals.Delete(m.Id)));
    }

    private void SendState() => page.Post(new ToPage.SavedGoalsState(goals.All()));

    private void Write(string requestId, Action write)
    {
        string? error = null;
        try
        {
            write();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or TeamRuleException)
        {
            error = e.Message;
        }
        try
        {
            SendState();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            error ??= e.Message; // an unreadable file must not swallow the answer the page waits for
        }
        page.Post(new ToPage.TeamDone(requestId, error));
    }
}
