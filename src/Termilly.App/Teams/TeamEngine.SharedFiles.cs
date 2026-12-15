namespace Termilly.Desktop.Teams;

/// <summary>Tasks of the plan that change the same files: you put them in order, or leave them side by side (SharedFiles.cs).</summary>
internal sealed partial class TeamEngine
{
    /// <summary>Your choice about one of the plan's shared files, while the plan waits for you.</summary>
    /// <param name="plan">The plan you read (its item): one replaced meanwhile has others.</param>
    /// <param name="index">Which one, by its place in the list.</param>
    /// <param name="choice">One of <see cref="SharedChoices"/>; empty: as if you hadn't chosen.</param>
    public void ChooseShared(string runId, string plan, int index, string? choice) => Change(runId, run =>
    {
        RequireOpenPlan(run, plan);
        if (index < 0 || index >= run.PlanShared.Count)
        {
            throw new TeamRuleException("The plan has no such shared file.");
        }
        if (choice is { Length: > 0 } && !SharedChoices.All.Contains(choice))
        {
            throw new TeamRuleException($"Answer with one of: {string.Join(", ", SharedChoices.All)}.");
        }
        PlanOverlaps.Choose(run, index, choice is { Length: > 0 } ? choice : null);
    });

    /// <summary>The plan you read still waits for you: the Orchestrator didn't replace it meanwhile.</summary>
    private static void RequireOpenPlan(TeamRun run, string plan)
    {
        if (!run.Inbox.Any(i => i.Id == plan && i.Kind == InboxKinds.Plan && i.Answer is null))
        {
            throw new TeamRuleException("The Orchestrator changed the plan meanwhile: read the new one.");
        }
    }

    /// <summary>A team that doesn't ask about the plan isn't stopped by them: Activity says so.</summary>
    private void NoteShared(TeamRun run)
    {
        foreach (var shared in run.PlanShared)
        {
            Say(run, TeamParties.Termilly, TeamParties.You, MessageKinds.Note, PlanOverlaps.SideBySideText(shared));
        }
    }
}
