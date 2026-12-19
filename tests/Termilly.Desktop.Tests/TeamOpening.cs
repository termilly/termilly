using Termilly.Desktop.Teams;

namespace Termilly.Desktop.Tests;

internal static class TeamOpening
{
    /// <summary>The page answering the member's latest opening, as it does right away.</summary>
    public static void MemberOpened(this TeamEngine engine, string runId, string memberId, string pane) =>
        engine.MemberOpened(runId, memberId, pane, engine.Runs().FirstOrDefault(r => r.Id == runId)?.Members.FirstOrDefault(m => m.Id == memberId)?.Launch!);
}
