using System.Globalization;
using System.IO;
using System.Text.Json.Nodes;
using Termilly.Desktop.Services;
using Termilly.Shared;

namespace Termilly.Desktop;

/// <summary>Which pull requests the Git window lists (js/gitpulls.js).</summary>
internal static class GitHubPullFilters
{
    public const string Open = "open";
    public const string Merged = "merged";
    public const string Closed = "closed";
    /// <summary>The open ones the user opened.</summary>
    public const string Mine = "mine";
    /// <summary>The open ones that ask the user for a review.</summary>
    public const string Review = "review";
    public static readonly string[] All = [Open, Merged, Closed, Mine, Review];
}

/// <summary>How a check, or all of a commit's checks together, stands.</summary>
internal static class GitHubCheckStates
{
    public const string Failing = "failing";
    public const string Running = "running";
    public const string Passing = "passing";
    /// <summary>It says neither: skipped, cancelled or neutral.</summary>
    public const string Other = "other";
    public static readonly string[] All = [Failing, Running, Passing, Other];
}

/// <summary>How a pull request goes into its base: gh pr merge's own flags, without the dashes.</summary>
internal static class GitHubMergeWays
{
    public const string Merge = "merge";
    public const string Squash = "squash";
    public const string Rebase = "rebase";
    public static readonly string[] All = [Merge, Squash, Rebase];
}

/// <summary>What a reviewer said on GitHub; a review without one of these is only a comment.</summary>
internal static class GitHubReviewStates
{
    public const string Approved = "approved";
    public const string ChangesRequested = "changes_requested";
    public static readonly string[] All = [Approved, ChangesRequested];
}

/// <summary>A page of the list; <paramref name="Next"/> asks for the one after it, null on the last.</summary>
internal sealed record GitHubPullPage(int Total, string? Next, IReadOnlyList<GitHubPullRow> Pulls);
/// <param name="Head">The branch it comes from, with its owner when that's a fork ("mkovac:fix-tray").</param>
/// <param name="Checks">One of <see cref="GitHubCheckStates"/>, or null when none ran.</param>
internal sealed record GitHubPullRow(int Number, string Title, string State, string Author, string CreatedAt, string Url, string Head, string Base,
    bool Fork, int Comments, bool NeedsReview, string? Checks, IReadOnlyList<GitHubClosedIssue> Closes);
/// <summary>An issue a pull request closes, which may be another repository's.</summary>
internal sealed record GitHubClosedIssue(int Number, string Repo, string Url);
/// <param name="CheckCount">All its checks; <paramref name="Checks"/> has the first hundred.</param>
/// <param name="CheckState">How they stand together, as GitHub says: one of <see cref="GitHubCheckStates"/>, or null when none ran.</param>
internal sealed record GitHubPull(int Number, string Title, string State, string Author, string CreatedAt, string Url, string Body, string Branch, string Head, string Base,
    string HeadCommit, string BaseCommit, bool Fork, bool Conflicts, int Files, int CommitCount, int CheckCount, string? CheckState, IReadOnlyList<GitHubClosedIssue> Closes, IReadOnlyList<string> MergeWays,
    IReadOnlyList<GitHubPullPost> Posts, IReadOnlyList<GitHubPullCommit> Commits, IReadOnlyList<GitHubPullCheck> Checks);
/// <summary>A comment or a review; <paramref name="Review"/> is one of <see cref="GitHubReviewStates"/>, or null.</summary>
internal sealed record GitHubPullPost(string Author, string Body, string CreatedAt, string? Review);
internal sealed record GitHubPullCommit(string Hash, string Subject, string Author, string Date);
/// <param name="Seconds">How long it took; null until it ended.</param>
internal sealed record GitHubPullCheck(string Name, string State, string? Url, int? Seconds);
/// <summary>What a pull request changes, as commits this repository has: everything from Since to Head.</summary>
internal sealed record GitHubPullRange(string Head, string Since);

internal interface IGitHubPulls
{
    GitHubPullPage Pulls(string root, string filter, string? search, string? after);
    GitHubPull Pull(string root, int number);
    /// <summary>Fetches a pull request's commits, without a branch for them, and says where its changes start.</summary>
    GitHubPullRange FetchPull(string root, string? head, string? baseCommit);
    void CommentOnPull(string root, int number, string? body);
    /// <summary>Merges it on GitHub, only while <paramref name="head"/> is still its newest commit.</summary>
    void MergePull(string root, int number, string? way, string? head);
}

/// <summary>Pull requests through gh: each list page and each pull request is one GraphQL question.</summary>
internal sealed partial class GitHub : IGitHubPulls
{
    private const string NoTags = "--no-tags";
    private const string MatchHead = "--match-head-commit";
    private const string FlagPrefix = "--";
    private static readonly TimeSpan FetchTimeout = TimeSpan.FromMinutes(2);

    public GitHubPullPage Pulls(string root, string filter, string? search, string? after)
    {
        root = git.CheckRoot(root);
        var origin = GitHubOrigin(root);
        return GitHubPullQuery.ParsePage(Checked(root, origin, GitHubPullQuery.ListArguments(OriginName(origin), filter, search, after), null));
    }

    public GitHubPull Pull(string root, int number)
    {
        root = git.CheckRoot(root);
        var origin = GitHubOrigin(root);
        return GitHubPullQuery.ParsePull(Checked(root, origin, GitHubPullQuery.PullArguments(OriginName(origin), Number(number)), null));
    }

    public GitHubPullRange FetchPull(string root, string? head, string? baseCommit)
    {
        root = git.CheckRoot(root);
        head = GitView.CheckHash(head);
        baseCommit = GitView.CheckHash(baseCommit);
        if (!HasCommit(root, head) || !HasCommit(root, baseCommit))
        {
            git.Write(root, [GitCommands.Fetch, NoTags, GitCommands.Origin, head, baseCommit], FetchTimeout);
        }
        return new(head, GitView.Text(git, root, GitCommands.MergeBase, baseCommit, head).Trim());
    }

    public void CommentOnPull(string root, int number, string? body) =>
        Checked(git.CheckRoot(root), [GitHubWords.Pr, GitHubIssueActions.Comment, Number(number), GitHubWords.Body, Required(body)]);

    public void MergePull(string root, int number, string? way, string? head) =>
        Checked(git.CheckRoot(root), MergeArguments(number, way, head), CreateTimeout);

    internal static IReadOnlyList<string> MergeArguments(int number, string? way, string? head) => GitHubMergeWays.All.Contains(way)
        ? [GitHubWords.Pr, GitHubMergeWays.Merge, Number(number), FlagPrefix + way, MatchHead, GitView.CheckHash(head)]
        : throw new ArgumentException("Unknown way to merge.");

    private static string OriginName(string origin) =>
        GitHubOutput.RepoName(origin) ?? throw new ArgumentException("This repository's origin doesn't name a GitHub repository.");

    private bool HasCommit(string root, string hash)
    {
        try
        {
            git.Run(root, [GitCommands.RevParse, GitCommands.Verify, GitCommands.QuietLong, hash + "^{commit}"]);
            return true;
        }
        catch (GitFailedException)
        {
            return false;
        }
    }
}
