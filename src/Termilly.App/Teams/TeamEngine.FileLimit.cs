using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Teams;

/// <summary>A specialist's file limit, checked on the commit it reports: asking it in the brief isn't enough.</summary>
internal sealed partial class TeamEngine
{
    /// <summary>
    /// What a reporter is told when its commit changes files it may not: null when it keeps to its limit. The task stays
    /// with it, and this is no round of the Reviewer's notes.
    /// </summary>
    private string? OutsideItsFiles(TeamRun run, RunMember member, RunTask task, string commit)
    {
        var limit = FileLimit.For(run, member.Specialist ? member.Name : null);
        if (limit.AllowsAny)
        {
            return null;
        }
        var outside = limit.Outside(ChangedBy(run, task, commit));
        if (outside.Count == 0)
        {
            return null;
        }
        var what = $"{string.Join(", ", outside)} {(outside.Count == 1 ? "is" : "are")} outside the files you may change ({limit}).";
        Say(run, TeamParties.Termilly, member.Id, MessageKinds.SendBack, $"#{task.Number}: {what}");
        return $"Not sent to review: {what} Put them back as they were, commit, and report again.";
    }

    private IReadOnlyList<string> ChangedBy(TeamRun run, RunTask task, string commit)
    {
        try
        {
            var start = task.StartCommit ?? throw new TeamRuleException("Termilly doesn't know where your task started, so it can't check your files: report_task failed, and say so.");
            return git.ChangedPaths(task.Folder!, new TaskSpan(run.TeamBranch, task.Branch!, start, commit));
        }
        catch (Exception e) when (e is IOException or ProcessTimeoutException or ProgramMissingException)
        {
            throw new TeamRuleException($"Termilly couldn't list the files your commit changes, so it isn't accepted: {e.Message} Report again.");
        }
    }
}
