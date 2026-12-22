namespace Termilly.Desktop.Teams;

/// <summary>A subtask you defined yourself.</summary>
/// <param name="Who">The specialist of the run's team that does it; none: a Builder.</param>
internal sealed record PlannedStep(string Title = "", string Details = "", string? Who = null);

/// <summary>
/// What Implement's window sets up besides the team: subtasks you defined, reviewers that are on every task, and how many
/// rounds they get before a task waits for you.
/// </summary>
internal sealed partial class TeamEngine
{
    private const string WholeTitle = "Check it as a whole";
    private const string WholeDetails =
        "Every other task is in this branch now. Read the whole change, run the project's tests, and put right what doesn't fit together. "
        + "When nothing has to change, report the commit the branch is at.";

    private static List<RunTask> StepsOf(TeamRun run, IReadOnlyList<PlannedStep> steps) => steps.Select((step, i) =>
    {
        var who = step.Who is { Length: > 0 } name
            ? run.Members.FirstOrDefault(m => m.Specialist && m.Name == name)?.Name ?? throw new TeamRuleException($"There's no member \"{name}\" for {step.Title}.")
            : null;
        return new RunTask { Number = i + 1, Title = step.Title.Trim(), Details = step.Details.Trim(), Who = who };
    }).ToList();

    /// <summary>
    /// A plan is in: with reviews at the end, a last task has the whole change reviewed; the reviewers on every task get
    /// their review of each task that is reviewed.
    /// </summary>
    private static void AddStandingReviews(TeamRun run)
    {
        var standing = run.Team.Members.Where(m => m is { Role: TeamRoles.Reviewer, Specialist.EveryTask: true }).ToList();
        var built = run.Tasks.Where(t => t.Role != TeamRoles.Reviewer).ToList();
        var reviewed = standing.Count > 0 || Find(run, TeamRoles.Reviewer) is not null;
        if (run.Team.Reviews is { AtEnd: true } && reviewed && built.Count > 1)
        {
            var whole = new RunTask { Number = run.Tasks.Count + 1, Title = WholeTitle, Details = WholeDetails, After = [.. built.Select(t => t.Number)], Whole = true };
            run.Tasks.Add(whole);
            built = [whole];
        }
        foreach (var task in built.Where(t => t.Role == TeamRoles.Builder))
        {
            run.Tasks.AddRange(standing.Select((member, i) => new RunTask
            {
                Number = run.Tasks.Count + i + 1, Title = $"Review #{task.Number}", After = [task.Number], Role = TeamRoles.Reviewer, Who = member.Specialist!.Name,
            }).ToList());
        }
    }

    private static bool IsOutOfRounds(TeamRun run, RunTask task) => run.Team.Reviews is { MostRounds: > 0 and var most } && task.ReviewRounds >= most;

    /// <summary>The reviewers' last round is over and they still have points: you accept it as it is, or send it back.</summary>
    private void WaitForYouAfterRounds(TeamRun run, RunTask task)
    {
        TaskFlow.OutOfRounds(task);
        task.NotByItself = $"still open after {task.ReviewRounds} review {(task.ReviewRounds == 1 ? "round" : "rounds")}: {task.Findings}";
        AskToAccept(run, task);
    }
}
