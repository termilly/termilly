using System.IO;
using Termilly.Desktop.Services;
using Termilly.Shared;

namespace Termilly.Desktop;

/// <summary>What came of giving Termilly a star: whether it has one now, whether it had it before, and whose it is.</summary>
internal sealed record GitHubStarGiven(bool Starred, bool Already = false, string? Login = null);

internal interface IGitHubStar
{
    GitHubStarGiven Give();
}

/// <summary>
/// Termilly's star on GitHub from the account gh is signed in to on this computer, so Termilly needs no sign-in or
/// token of its own. Only ever given when the user asks. Without gh, its sign-in or GitHub's answer there's no star,
/// and the page opens the repository in the browser instead (js/giftstar.js).
/// </summary>
internal sealed class GitHubStar(IProcessRunner runner) : IGitHubStar
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(15);
    private static readonly string Endpoint = $"user/starred/{GitHubOutput.RepoName(Product.RepositoryUrl)}";

    public GitHubStarGiven Give()
    {
        // GitHub answers the first with an error when there's no star yet.
        var already = Run([GitHubWords.Api, GitHubWords.Hostname, GitHubWords.Host, Endpoint]) is not null;
        return already || Run([GitHubWords.Api, GitHubWords.Hostname, GitHubWords.Host, GitHubWords.Method, GitHubWords.Put, Endpoint]) is not null
            ? new(true, already, Run(GitHub.LoginArguments)?.Trim())
            : new(false);
    }

    /// <summary>What gh says, or null when it can't: not installed, not signed in, no network, or GitHub refused.</summary>
    private string? Run(IReadOnlyList<string> args)
    {
        try
        {
            var result = runner.Run(new ProcessRequest(GitHub.Program, args)
            {
                Timeout = Timeout, Environment = new Dictionary<string, string> { [GitHub.PromptDisabled] = "1" },
            });
            return result.Succeeded ? result.Text : null;
        }
        catch (Exception e) when (e is ProgramMissingException or ProcessTimeoutException)
        {
            return null;
        }
    }
}
