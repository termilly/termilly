namespace Termilly.Desktop.Teams;

/// <summary>A plan's usage window that is used up, and when it's back.</summary>
internal sealed record UsedUpWindow(string Window, DateTimeOffset Until);

/// <summary>Which of a plan's windows an agent ran into.</summary>
internal static class UsageLimit
{
    /// <summary>A window this full, when its agent was refused, is the one that refused it: the last figures come from before.</summary>
    public const double NearlyFull = 99;
    public const double Full = 100;
    private const string SaysWeekly = "weekly";
    private static readonly string[] SaysFiveHour = ["session limit", "5-hour", "five-hour"];

    /// <param name="said">The agent's own words when it stopped, which may name the window.</param>
    /// <param name="full">How much of a window counts as used up when the words don't name one.</param>
    /// <returns>Null when the figures don't tell, or the window is back already.</returns>
    public static UsedUpWindow? Of(PlanLimits? limits, string? said, double full, DateTimeOffset now)
    {
        var windows = new[] { (Name: LimitWindows.FiveHour, Figures: limits?.FiveHour), (Name: LimitWindows.Weekly, Figures: limits?.SevenDay) }
            .Where(w => w.Figures?.ResetsAt is { } at && DateTimeOffset.FromUnixTimeSeconds(at) > now).ToList();
        var named = Named(said);
        var used = windows.Where(w => named is null ? w.Figures!.Used >= full : w.Name == named).OrderBy(w => w.Figures!.ResetsAt).ToList();
        return used.Count == 0 ? null : new UsedUpWindow(used[^1].Name, DateTimeOffset.FromUnixTimeSeconds(used[^1].Figures!.ResetsAt!.Value));
    }

    private static string? Named(string? said) =>
        said is null ? null
        : said.Contains(SaysWeekly, StringComparison.OrdinalIgnoreCase) ? LimitWindows.Weekly
        : SaysFiveHour.Any(s => said.Contains(s, StringComparison.OrdinalIgnoreCase)) ? LimitWindows.FiveHour
        : null;
}
