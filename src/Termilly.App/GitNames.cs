namespace Termilly.Desktop;

/// <summary>
/// What a chat needs to know the branches, pull requests and issues an agent names (js/gitmentions.js): the repository's
/// page on GitHub, and its branches.
/// </summary>
/// <param name="Web">https://github.com/owner/name; null when its origin isn't on GitHub.</param>
/// <param name="Local">The branches here.</param>
/// <param name="Pushed">The branches origin has, without "origin/".</param>
internal sealed record GitNames(string? Web, IReadOnlyList<string> Local, IReadOnlyList<string> Pushed)
{
    private const string OriginPrefix = GitCommands.Refs.RemotesPrefix + GitCommands.Origin + "/";
    private static readonly GitNames None = new(null, [], []);

    /// <summary>The names of the repository a folder is in; none outside one.</summary>
    public static GitNames Of(string? folder, GitRunner git)
    {
        if (git.RootOf(folder) is not { } root)
        {
            return None;
        }
        var refs = GitView.Text(git, root, GitCommands.ForEachRef, "--format=%(refname)", GitCommands.Refs.Heads, OriginPrefix)
            .Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        return new(WebOf(root, git), Under(refs, GitCommands.Refs.HeadsPrefix), [.. Under(refs, OriginPrefix).Where(name => name != GitCommands.Head)]);
    }

    private static List<string> Under(IEnumerable<string> refs, string prefix) =>
        [.. refs.Where(r => r.StartsWith(prefix, StringComparison.Ordinal)).Select(r => r[prefix.Length..])];

    private static string? WebOf(string root, GitRunner git)
    {
        try
        {
            var origin = GitView.Text(git, root, GitCommands.Remote, GitCommands.Options.GetUrl, GitCommands.Origin);
            return GitHubOutput.RepoName(origin) is { } name ? $"https://{GitHubWords.Host}/{name}" : null;
        }
        catch (GitFailedException)
        {
            return null; // no origin
        }
    }
}
