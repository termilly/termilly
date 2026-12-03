using System.Globalization;
using System.Text;

namespace Termilly.Desktop.Teams;

/// <summary>
/// A run's summary as Markdown: saved in the repository when you tick it, and a pull request's description. The same
/// parts as the Summary view (js/teamsummary.js): the verdict, the goal, what each task did, how it was checked,
/// what was noticed, what it took.
/// </summary>
internal static class SummaryMarkdown
{
    /// <summary>How much of a commit's id is shown.</summary>
    private const int ShortCommit = 7;
    private const string Dollars = "0.00";

    public static string Of(TeamRun run)
    {
        var summary = run.Summary;
        var b = new StringBuilder();
        b.AppendLine(CultureInfo.InvariantCulture, $"# {run.Name}").AppendLine();
        b.AppendLine(summary?.Met == false ? "**The goal isn't met.**" : "**The goal is met.**");
        if (summary?.Text is { Length: > 0 } text)
        {
            b.AppendLine().AppendLine(text);
        }
        b.AppendLine().AppendLine("## The goal").AppendLine().AppendLine(run.Goal);
        b.AppendLine().AppendLine("## What was done").AppendLine();
        foreach (var task in run.Tasks)
        {
            var says = summary?.Tasks.FirstOrDefault(n => n.Number == task.Number)?.Says;
            b.AppendLine(CultureInfo.InvariantCulture, $"- #{task.Number} {task.Title}{(says is { Length: > 0 } ? $": {says}" : "")}{Numbers(task)}");
        }
        Checks(b, run);
        if (summary is { Noticed.Count: > 0 })
        {
            b.AppendLine().AppendLine("## Noticed on the way").AppendLine();
            foreach (var noticed in summary.Noticed)
            {
                b.AppendLine(CultureInfo.InvariantCulture, $"- {noticed}");
            }
        }
        b.AppendLine().AppendLine(CultureInfo.InvariantCulture, $"Team {run.Team.Name}, branch {run.TeamBranch}, {Took(run)}, ${run.Cost.ToString(Dollars, CultureInfo.InvariantCulture)} (Claude Code).");
        return b.ToString();
    }

    /// <summary>A task's numbers after it: files, lines, commit.</summary>
    private static string Numbers(RunTask task)
    {
        var parts = new List<string>();
        if (task.Changes is { } c)
        {
            parts.Add(string.Create(CultureInfo.InvariantCulture, $"{c.Files} file{(c.Files == 1 ? "" : "s")}, +{c.Added} -{c.Removed}"));
        }
        if (task.Commit is { Length: > 0 } commit)
        {
            parts.Add(commit[..Math.Min(ShortCommit, commit.Length)]);
        }
        return parts.Count > 0 ? $" ({string.Join(", ", parts)})" : "";
    }

    private static void Checks(StringBuilder b, TeamRun run)
    {
        b.AppendLine().AppendLine("## How it was checked").AppendLine();
        if (run.Check.Length > 0)
        {
            b.AppendLine(CultureInfo.InvariantCulture, $"- `{run.Check}` passed on {run.TeamBranch} after each task was accepted.");
        }
        var rounds = run.Tasks.Sum(t => t.Rounds);
        b.AppendLine(CultureInfo.InvariantCulture, $"- Each task was reviewed before it was accepted; {rounds} went back for changes.");
    }

    /// <summary>How long the run took, from its start to its summary.</summary>
    private static string Took(TeamRun run)
    {
        var took = (run.Summary?.At ?? run.Started) - run.Started;
        return took.TotalHours >= 1
            ? string.Create(CultureInfo.InvariantCulture, $"{(int)took.TotalHours} h {took.Minutes} min")
            : string.Create(CultureInfo.InvariantCulture, $"{Math.Max(1, (int)took.TotalMinutes)} min");
    }
}
