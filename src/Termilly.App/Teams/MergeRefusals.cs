namespace Termilly.Desktop.Teams;

/// <summary>
/// git's refusals to merge that Termilly knows, said in its own words with the files git named; what isn't one of
/// them stays in git's words.
/// </summary>
internal static class MergeRefusals
{
    private const string LocalChanges = "Your local changes to the following files would be overwritten by merge:";
    private const string UntrackedFiles = "untracked working tree files would be overwritten by merge:";

    /// <summary>Our words for git's reason (as GitFailure.Reason gives it), or null when it isn't a refusal we know.</summary>
    public static string? Words(string reason)
    {
        if (FilesAfter(reason, LocalChanges) is { } changed)
        {
            return $"Your folder has changes that aren't committed in {changed}, which the merge changes too: commit them, then Try again.";
        }
        return FilesAfter(reason, UntrackedFiles) is { } untracked
            ? $"Your folder has files git doesn't track that the merge adds ({untracked}): move them away, then Try again."
            : null;
    }

    private static string? FilesAfter(string reason, string refusal)
    {
        var at = reason.IndexOf(refusal, StringComparison.OrdinalIgnoreCase);
        return at < 0 ? null : reason[(at + refusal.Length)..].Trim();
    }
}
