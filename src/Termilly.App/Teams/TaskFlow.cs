namespace Termilly.Desktop.Teams;

/// <summary>A step a team's rules don't allow (a review of a commit that isn't the reported one, a Land before approval).</summary>
internal class TeamRuleException(string message) : Exception(message);

/// <summary>
/// The one place a task's state changes, so no task skips review or lands unapproved whatever an agent says. Each step
/// checks the state it starts from and refuses the rest.
/// </summary>
internal static class TaskFlow
{
    /// <summary>States in which a task holds its member's slot: from starting until it lands or fails.</summary>
    public static readonly string[] Busy = [TeamTaskStates.Working, TeamTaskStates.Blocked, TeamTaskStates.InReview, TeamTaskStates.SentBack, TeamTaskStates.Approved, TeamTaskStates.Landing];

    /// <summary>The plan is approved: tasks that wait on nothing are ready, and the run starts.</summary>
    public static void ApprovePlan(TeamRun run)
    {
        if (run.State != RunStates.PlanReady)
        {
            throw new TeamRuleException("There's no plan waiting for approval.");
        }
        run.State = RunStates.Running;
        ReadyNext(run);
    }

    /// <summary>A task added before all the others: none of them starts until it has landed.</summary>
    public static void PutFirst(TeamRun run, RunTask first)
    {
        for (var i = 0; i < run.Tasks.Count; i++)
        {
            // The rest wait for one of these already; a review row only ever follows its own task.
            if (run.Tasks[i] is { After.Count: 0, State: TeamTaskStates.Planned or TeamTaskStates.Ready } task && task.Role != TeamRoles.Reviewer)
            {
                run.Tasks[i] = task with { After = [first.Number], State = TeamTaskStates.Planned };
            }
        }
        run.Tasks.Insert(0, first);
    }

    /// <summary>Planned tasks whose tasks before them have all landed become ready; returns them.</summary>
    public static IReadOnlyList<RunTask> ReadyNext(TeamRun run)
    {
        FollowReviews(run);
        var landed = run.Tasks.Where(t => t.State == TeamTaskStates.Landed).Select(t => t.Number).ToHashSet();
        var ready = run.Tasks.Where(t => t.Role != TeamRoles.Reviewer && t.State == TeamTaskStates.Planned && t.After.All(landed.Contains)).ToList();
        foreach (var task in ready)
        {
            task.State = TeamTaskStates.Ready;
        }
        return ready;
    }

    /// <summary>A member starts on a ready task (or one sent back to it).</summary>
    public static void Start(RunTask task, string member)
    {
        Expect(task, TeamTaskStates.Ready, TeamTaskStates.SentBack);
        task.State = TeamTaskStates.Working;
        task.Member = member;
    }

    /// <summary>The builder says the task is done, at a commit: it goes to review.</summary>
    public static void Done(RunTask task, string commit, string summary)
    {
        Expect(task, TeamTaskStates.Working);
        if (string.IsNullOrWhiteSpace(commit))
        {
            throw new TeamRuleException("A finished task needs the commit it's at: commit your work, then report it.");
        }
        task.State = TeamTaskStates.InReview;
        task.Commit = commit.Trim();
        task.Summary = summary;
    }

    /// <summary>The builder asks a question and waits.</summary>
    public static void Block(RunTask task, string question)
    {
        Expect(task, TeamTaskStates.Working);
        task.State = TeamTaskStates.Blocked;
        task.Answers.Add($"Q: {question}");
    }

    /// <summary>An answer came: the builder goes on.</summary>
    public static void Answer(RunTask task, string answer)
    {
        Expect(task, TeamTaskStates.Blocked);
        task.State = TeamTaskStates.Working;
        task.Answers.Add($"A: {answer}");
    }

    /// <summary>The builder gave up on it.</summary>
    public static void Fail(RunTask task, string summary)
    {
        Expect(task, TeamTaskStates.Working, TeamTaskStates.Blocked);
        task.State = TeamTaskStates.Failed;
        task.Summary = summary;
        task.Member = null;
    }

    /// <summary>A failed task tried again.</summary>
    public static void Retry(RunTask task)
    {
        Expect(task, TeamTaskStates.Failed);
        task.State = TeamTaskStates.Ready;
    }

    /// <summary>The plan's rows that are a specialist's review of this task.</summary>
    public static IEnumerable<RunTask> ReviewsOf(TeamRun run, RunTask task) =>
        run.Tasks.Where(t => t.Role == TeamRoles.Reviewer && t.After.Contains(task.Number));

    /// <summary>
    /// Whether a reviewer approved what the task is at now: <paramref name="by"/> is a specialist's review row, or the
    /// task itself for the team's Reviewer. Every send back is a new round, so an earlier approval counts no more.
    /// </summary>
    public static bool Passed(RunTask by, RunTask task) => by.Passed is { } pass && pass.Round == task.Rounds && pass.Commit == task.Commit;

    /// <summary>Whether a reviewer said something, either way, about what the task is at now.</summary>
    public static bool Answered(RunTask by, RunTask task) => Passed(by, task) || Refused(by, task);

    private static bool Refused(RunTask by, RunTask task) => by.Refused is { } no && no.Round == task.Rounds && no.Commit == task.Commit;

    /// <summary>A task nobody reviews by itself: the run's last task has the whole change reviewed.</summary>
    public static bool ReviewedAtEnd(TeamRun run, RunTask task) => !task.Whole && run.Tasks.Any(t => t.Whole);

    /// <summary>
    /// A verdict on the reported commit, the team's Reviewer's or (with its <paramref name="row"/>) a specialist's.
    /// Approved, and waiting for your Land, only once every one of them approved it; sent back by any goes to the builder.
    /// </summary>
    public static void Review(TeamRun run, RunTask task, string commit, bool approve, string findings, RunTask? row = null)
    {
        Expect(task, TeamTaskStates.InReview);
        if (!SameCommit(task.Commit, commit))
        {
            throw new TeamRuleException($"Task #{task.Number} is at commit {task.Commit}; review that one.");
        }
        if (row is not null)
        {
            row.Findings = findings;
        }
        if (approve)
        {
            (row ?? task).Passed = new ReviewPass(task.Commit!, task.Rounds);
            // With specialists on it, the notes a send back left stay for the others to check.
            if (!ReviewsOf(run, task).Any())
            {
                task.Findings = findings;
            }
            var teams = !HasReviewer(run) || ReviewedAtEnd(run, task) || Passed(task, task);
            if (OneIsEnough(run))
            {
                task.State = TeamTaskStates.Approved;
            }
            else if (teams && ReviewsOf(run, task).All(r => Passed(r, task)))
            {
                task.State = TeamTaskStates.Approved;
            }
        }
        else
        {
            SendBackFromReview(run, task, findings, row);
        }
    }

    private static bool OneIsEnough(TeamRun run) => run.Team?.Reviews?.OneIsEnough == true;

    private static bool HasReviewer(TeamRun run) => run.Members.Any(m => m.Role == TeamRoles.Reviewer && !m.Specialist);

    /// <summary>Sent back by one; where one approval is enough, only once every reviewer did, with what they all found.</summary>
    private static void SendBackFromReview(TeamRun run, RunTask task, string findings, RunTask? row)
    {
        if (OneIsEnough(run))
        {
            var others = ReviewsOf(run, task).Where(r => r != row);
            var all = row is not null && HasReviewer(run) ? others.Append(task) : others;
            var said = all.Where(r => Refused(r, task)).ToList();
            findings = said.Count > 0 ? $"{task.Findings} {findings}" : findings;
            if (said.Count < all.Count())
            {
                (row ?? task).Refused = new ReviewPass(task.Commit!, task.Rounds);
                task.Findings = findings;
                return;
            }
        }
        task.Findings = findings;
        task.State = TeamTaskStates.SentBack;
        task.Rounds++;
        task.ReviewRounds++;
    }

    /// <summary>Its reviewers still have points after the last round: it waits for you as it is.</summary>
    public static void OutOfRounds(RunTask task)
    {
        Expect(task, TeamTaskStates.SentBack);
        task.State = TeamTaskStates.Approved;
    }

    /// <summary>
    /// A specialist's review row is never built: it shows in review while its member is on the task or has approved
    /// it, and is accepted (and taken back out) with the task.
    /// </summary>
    public static void FollowReviews(TeamRun run)
    {
        foreach (var row in run.Tasks.Where(t => t.Role == TeamRoles.Reviewer))
        {
            var task = run.Tasks.First(t => t.Number == row.After[0]);
            var on = run.Members.Any(m => m.Specialist && m.Name == row.Who && m.Task == task.Number);
            var reviewing = task.State is TeamTaskStates.InReview or TeamTaskStates.Approved or TeamTaskStates.Landing && (on || Passed(row, task));
            row.State = task.State == TeamTaskStates.Landed ? TeamTaskStates.Landed : reviewing ? TeamTaskStates.InReview : TeamTaskStates.Planned;
        }
    }

    /// <summary>Refuses a Send back of a task that doesn't wait for you, or one that doesn't say what should change.</summary>
    public static void CanSendBack(RunTask task, string what)
    {
        Expect(task, TeamTaskStates.Approved);
        if (string.IsNullOrWhiteSpace(what))
        {
            throw new TeamRuleException("Say what should change.");
        }
    }

    /// <summary>You sent an approved task back with what should change, instead of accepting it.</summary>
    public static void SendBack(RunTask task, string what)
    {
        CanSendBack(task, what);
        task.State = TeamTaskStates.SentBack;
        task.Findings = what.Trim();
        task.Rounds++;
    }

    /// <summary>A task sent back with no member on it (accepted, then undone): a free builder takes it.</summary>
    public static void Release(RunTask task)
    {
        Expect(task, TeamTaskStates.SentBack);
        task.State = TeamTaskStates.Ready;
        task.Member = null;
    }

    /// <summary>An accepted task's merge was taken back out: it waits for your Accept again, and what waits on it waits too.</summary>
    public static void Unaccept(TeamRun run, RunTask task)
    {
        Expect(task, TeamTaskStates.Landed);
        task.State = TeamTaskStates.Approved;
        FollowReviews(run);
        var gone = ReviewsOf(run, task).Select(r => r.Number).Append(task.Number).ToHashSet();
        foreach (var next in run.Tasks.Where(t => t.State == TeamTaskStates.Ready && t.After.Any(gone.Contains)))
        {
            next.State = TeamTaskStates.Planned;
        }
    }

    /// <summary>You pressed Land: Termilly merges it and runs the check.</summary>
    public static void Land(RunTask task)
    {
        Expect(task, TeamTaskStates.Approved);
        task.State = TeamTaskStates.Landing;
    }

    /// <summary>A landing that didn't start (the team branch needs you first): approved again, Land still there.</summary>
    public static void Unland(RunTask task)
    {
        Expect(task, TeamTaskStates.Landing);
        task.State = TeamTaskStates.Approved;
    }

    /// <summary>The merge and check passed: landed. Or they didn't: back to its builder with why.</summary>
    public static void Landed(RunTask task, bool ok, string why = "")
    {
        Expect(task, TeamTaskStates.Landing);
        if (ok)
        {
            task.State = TeamTaskStates.Landed;
            task.Member = null;
        }
        else
        {
            task.State = TeamTaskStates.SentBack;
            task.Findings = why;
            task.Rounds++;
        }
    }

    /// <summary>Whether a commit given matches the one reported (a short hash names the same commit as its full one).</summary>
    public static bool SameCommit(string? reported, string given) =>
        reported is { Length: > 0 } r && given.Trim() is { Length: >= MinHash } g
        && (r.StartsWith(g, StringComparison.OrdinalIgnoreCase) || g.StartsWith(r, StringComparison.OrdinalIgnoreCase));

    /// <summary>The fewest characters of a commit hash taken as naming one.</summary>
    private const int MinHash = 7;

    private static void Expect(RunTask task, params string[] from)
    {
        if (!from.Contains(task.State))
        {
            throw new TeamRuleException($"Task #{task.Number} is {task.State}; that step needs it {string.Join(" or ", from)}.");
        }
    }
}

/// <summary>
/// Which ready tasks start now: within the team's builders at once, one Designer, by number. A task whose specialist is
/// busy is passed over, so it takes no slot another could have.
/// </summary>
internal static class TeamScheduler
{
    /// <summary>The role that does a task no specialist has: a design goes to a Builder in a team without a Designer.</summary>
    public static string DoerRole(TeamRun run, RunTask task) =>
        task.Role == TeamRoles.Designer && run.Members.Any(m => m.Role == TeamRoles.Designer) ? TeamRoles.Designer : TeamRoles.Builder;

    /// <summary>How many tasks of a role can be under way at once.</summary>
    public static int Slots(TeamRun run, string role) => role == TeamRoles.Builder ? Math.Max(1, run.Team.BuildersAtOnce) : 1;

    public static IReadOnlyList<RunTask> ToStart(TeamRun run)
    {
        if (run.State != RunStates.Running)
        {
            return [];
        }
        var picked = new List<RunTask>();
        var free = run.Members.Where(m => m.Specialist && m.Task is null).Select(m => m.Name).ToHashSet();
        foreach (var role in new[] { TeamRoles.Builder, TeamRoles.Designer })
        {
            var slots = Slots(run, role);
            var busy = run.Tasks.Count(t => t.Role == role && TaskFlow.Busy.Contains(t.State));
            picked.AddRange(run.Tasks.Where(t => t.Role == role && t.State == TeamTaskStates.Ready).OrderBy(t => t.Number).Where(t => t.Who is null || free.Remove(t.Who)).Take(Math.Max(0, slots - busy)));
        }
        return picked;
    }
}
