using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Teams;

/// <summary>
/// A specialist's file limit, checked on the commit it reports and again as it's accepted (the team branch may have
/// moved by then): asking it in the brief isn't enough.
/// </summary>
internal sealed partial class TeamEngine
{
    /// <summary>
    /// What a reporter is told when its commit changes files it may not: null when it keeps to its limit. The task stays
    /// with it, and this is no round of the Reviewer's notes.
    /// </summary>
    private string? RefusedReport(TeamRun run, RunMember member, RunTask task, string commit)
    {
        string? what;
        try
        {
            what = OutsideItsFiles(FileLimit.For(run, task.Who), task.Folder!, run.TeamBranch, commit);
        }
        catch (Exception e) when (e is IOException or ProcessTimeoutException or ProgramMissingException)
        {
            throw new TeamRuleException($"Termilly couldn't list the files your commit changes, so it isn't accepted: {e.Message} Report again.");
        }
        if (what is null)
        {
            return null;
        }
        Say(run, TeamParties.Termilly, member.Id, MessageKinds.SendBack, $"#{task.Number}: {what}");
        return $"Not sent to review: {what} Put them back as they were, commit, and report again.";
    }

    /// <summary>Which files accepting a commit would change that the limit doesn't allow, in a sentence; null: none.</summary>
    private string? OutsideItsFiles(FileLimit limit, string folder, string teamBranch, string commit)
    {
        if (limit.AllowsAny)
        {
            return null;
        }
        // What accepting it would change: a change another accepted task already put in the team branch isn't counted,
        // it was reviewed and accepted there.
        var outside = limit.Outside(git.ChangedPaths(folder, teamBranch, commit));
        return outside.Count == 0 ? null : $"{string.Join(", ", outside)} {(outside.Count == 1 ? "is" : "are")} outside the files you may change ({limit}).";
    }
}
