using System.Text.Json.Nodes;

namespace Termilly.Desktop;

/// <summary>
/// A pull request's checks, from gh's statusCheckRollup, counted by how they stand: a check run says its conclusion
/// once it's complete, a commit status its state. Anything not yet decided counts as pending.
/// </summary>
internal static class GitHubPrChecks
{
    private const string Rollup = "statusCheckRollup";
    private const string Conclusion = "conclusion";
    private const string StateField = "state";

    private static readonly HashSet<string> Passed = new(StringComparer.OrdinalIgnoreCase) { "SUCCESS", "NEUTRAL", "SKIPPED" };
    private static readonly HashSet<string> Failed = new(StringComparer.OrdinalIgnoreCase)
        { "FAILURE", "ERROR", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE", "STALE" };

    /// <summary>The fields gh is asked for besides number, url and state.</summary>
    public const string Fields = "baseRefName,reviewDecision," + Rollup;

    /// <summary>The checks of a pull request's JSON: passed, failed, pending.</summary>
    public static (int Passed, int Failed, int Pending) Count(JsonNode pr)
    {
        var (passed, failed, pending) = (0, 0, 0);
        foreach (var check in pr[Rollup]?.AsArray() ?? [])
        {
            var said = check?[Conclusion]?.GetValue<string>() is { Length: > 0 } conclusion ? conclusion : check?[StateField]?.GetValue<string>() ?? "";
            if (Passed.Contains(said))
            {
                passed++;
            }
            else if (Failed.Contains(said))
            {
                failed++;
            }
            else
            {
                pending++;
            }
        }
        return (passed, failed, pending);
    }
}
