using System.Globalization;

namespace Termilly.Desktop.Teams;

/// <summary>Tasks of a plan that change the same files and that nothing keeps apart: they may conflict when the second is accepted.</summary>
/// <param name="Tasks">Their numbers, in order.</param>
/// <param name="Files">The files they all change, as paths from the repository's top.</param>
/// <param name="Written">The same files as the tasks name them, to find them there.</param>
/// <param name="Choice">What you said about them (<see cref="SharedChoices"/>); null: nothing yet, they run as planned.</param>
/// <param name="Settled">They can't run at the same time any more, by your choice here or about others.</param>
internal sealed record SharedFiles(IReadOnlyList<int> Tasks, IReadOnlyList<string> Files, IReadOnlyList<string> Written, string? Choice = null, bool Settled = false);

/// <summary>Which of a plan's tasks would change the same files at the same time, and putting them in order.</summary>
internal static class PlanOverlaps
{
    /// <summary>The plan's shared files, one entry for each set of tasks.</summary>
    public static IReadOnlyList<SharedFiles> Find(TeamRun run)
    {
        var waits = Waits(run.Tasks);
        // A review builds nothing, whatever files it names.
        return
        [
            .. run.Tasks.Where(t => t.Role != TeamRoles.Reviewer)
                .SelectMany(task => task.Files.Select(written => (File: FileLimit.FromTop(written), Written: written, Task: task)))
                .Where(x => x.File.Length > 0)
                .GroupBy(x => x.File, FilePaths.Comparer)
                .Select(g => (File: g.Key, Written: g.Select(x => x.Written), Tasks: Together(run, [.. g.Select(x => x.Task).Distinct()], waits)))
                .Where(x => x.Tasks.Count > 0)
                .GroupBy(x => string.Join(' ', x.Tasks), StringComparer.Ordinal)
                .Select(g => new SharedFiles(g.First().Tasks, [.. g.Select(x => x.File)], [.. g.SelectMany(x => x.Written).Distinct(StringComparer.Ordinal)])),
        ];
    }

    /// <summary>Takes your choice about one of them (null: undone), and puts the tasks in the order all your choices ask for.</summary>
    public static void Choose(TeamRun run, int index, string? choice)
    {
        var shared = run.PlanShared.Select((s, i) => i == index ? s with { Choice = choice } : s).ToList();
        // From the plan's own order each time, so undoing one choice leaves what another still asks for.
        for (var i = 0; i < run.Tasks.Count; i++)
        {
            var task = run.Tasks[i];
            run.Tasks[i] = task with { After = [.. task.After.Except(task.AfterShared)], AfterShared = [] };
        }
        foreach (var ordered in shared.Where(s => s.Choice == SharedChoices.InOrder))
        {
            foreach (var (first, second) in ordered.Tasks.Zip(ordered.Tasks.Skip(1)))
            {
                PutAfter(run, first, second);
            }
        }
        var waits = Waits(run.Tasks);
        run.PlanShared = [.. shared.Select(s => s with { Settled = Together(run, [.. run.Tasks.Where(t => s.Tasks.Contains(t.Number))], waits).Count == 0 })];
    }

    /// <summary>"#4 waits for #2." for each task you made wait; empty when there's none.</summary>
    public static string OrderedText(TeamRun run) =>
        string.Join(" ", run.Tasks.Where(t => t.AfterShared.Count > 0).Select(t => $"#{t.Number.ToString(CultureInfo.InvariantCulture)} waits for {Names(t.AfterShared)}."));

    /// <summary>"#2 and #4 both change a.js, b.js and run side by side", for a plan nobody is asked about.</summary>
    public static string SideBySideText(SharedFiles shared) =>
        $"{Names(shared.Tasks)} {(shared.Tasks.Count == 2 ? "both" : "all")} change {string.Join(", ", shared.Files)} and run side by side";

    /// <summary>"#2, #4 and #5".</summary>
    private static string Names(IReadOnlyList<int> tasks)
    {
        var names = tasks.Select(n => $"#{n.ToString(CultureInfo.InvariantCulture)}").ToList();
        return names.Count == 1 ? names[0] : $"{string.Join(", ", names.SkipLast(1))} and {names[^1]}";
    }

    private static void PutAfter(TeamRun run, int first, int second)
    {
        if (Waits(run.Tasks)[second].Contains(first))
        {
            return;
        }
        var at = run.Tasks.FindIndex(t => t.Number == second);
        var task = run.Tasks[at];
        run.Tasks[at] = task with { After = [.. task.After, first], AfterShared = [.. task.AfterShared, first] };
    }

    /// <summary>Of these tasks, the ones that can be under way at the same time as another of them.</summary>
    private static List<int> Together(TeamRun run, IReadOnlyList<RunTask> tasks, Dictionary<int, HashSet<int>> waits) =>
        [.. tasks.Where(a => tasks.Any(b => a.Number != b.Number && CanOverlap(run, a, b, waits))).Select(t => t.Number).Order()];

    private static bool CanOverlap(TeamRun run, RunTask a, RunTask b, Dictionary<int, HashSet<int>> waits) =>
        !waits[a.Number].Contains(b.Number) && !waits[b.Number].Contains(a.Number)
        && !TakeTurns(run, a, b);

    /// <summary>The same one does both: a role's free slot, and a specialist, come back only once the task is accepted.</summary>
    private static bool TakeTurns(TeamRun run, RunTask a, RunTask b)
    {
        if (a.Role == b.Role && TeamScheduler.Slots(run, a.Role) == 1)
        {
            return true;
        }
        if (a.Who is not null || b.Who is not null)
        {
            return a.Who == b.Who;
        }
        // A design is a Builder's in a team without a Designer.
        var doer = TeamScheduler.DoerRole(run, a);
        return doer == TeamScheduler.DoerRole(run, b) && TeamScheduler.Slots(run, doer) == 1;
    }

    /// <summary>Every task each one waits for, also through others. A task only ever waits for earlier ones.</summary>
    private static Dictionary<int, HashSet<int>> Waits(IReadOnlyList<RunTask> tasks)
    {
        var waits = new Dictionary<int, HashSet<int>>();
        foreach (var task in tasks.OrderBy(t => t.Number))
        {
            waits[task.Number] = [.. task.After, .. task.After.SelectMany(n => waits.GetValueOrDefault(n) ?? [])];
        }
        return waits;
    }
}
