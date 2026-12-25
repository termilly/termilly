using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;
using Termilly.Shared;

namespace Termilly.Desktop;

/// <summary>What a pull request's reviews come to, in the sidebar (js/pullstatusrules.js).</summary>
internal static class GitHubReviewDecisions
{
    public const string Approved = "approved";
    public const string ChangesRequested = "changes_requested";
    /// <summary>It waits for a review: the repository requires one, or somebody was asked.</summary>
    public const string Waiting = "waiting";
    public static readonly string[] All = [Approved, ChangesRequested, Waiting];
}

/// <summary>
/// The pull requests the sidebar shows for a repository: <paramref name="Pulls"/>, once each; which of them are the user's
/// own open ones; and which belongs to each place asked about.
/// </summary>
internal sealed record GitHubSidebarPulls(IReadOnlyList<GitHubSidebarPull> Pulls, IReadOnlyList<int> Mine, IReadOnlyList<GitHubBranchPull> Branches);
internal sealed record GitHubBranchPull(string Root, string Branch, int Number);
/// <param name="HeadCommit">Its newest commit.</param>
/// <param name="MergeUnknown">GitHub is still working out whether it conflicts.</param>
/// <param name="CheckCount">All its checks; <paramref name="Checks"/> has the first hundred.</param>
/// <param name="CheckState">How they stand together: one of <see cref="GitHubCheckStates"/>, or null when none ran.</param>
/// <param name="Review">One of <see cref="GitHubReviewDecisions"/>, or null when nobody has to review it.</param>
/// <param name="Reviewers">Who gave that review.</param>
internal sealed record GitHubSidebarPull(int Number, string Title, string State, string Url, string Branch, string Base, string HeadCommit, bool Conflicts, bool MergeUnknown,
    int CheckCount, string? CheckState, IReadOnlyList<GitHubPullCheck> Checks, string? Review, IReadOnlyList<string> Reviewers);

/// <summary>A folder and the repository on GitHub its origin names, in small letters; null for one that isn't there.</summary>
internal sealed record GitHubFolder(string Root, string? Repo);

internal interface IGitHubBranchPulls
{
    /// <summary>Which repository each folder is of now: an origin can change any time, so nothing is kept.</summary>
    IReadOnlyList<GitHubFolder> Origins(IReadOnlyList<string>? roots);

    /// <summary>The user's open pull requests in a repository, and those of some of its branches: one question to GitHub.</summary>
    GitHubSidebarPulls BranchPulls(string root, string? repo, IReadOnlyList<FromPage.GitHubPlace>? places);
}

internal sealed partial class GitHub : IGitHubBranchPulls
{
    private const string LocalBranches = "refs/heads/";

    public IReadOnlyList<GitHubFolder> Origins(IReadOnlyList<string>? roots) => [.. (roots ?? []).Select(root => new GitHubFolder(root, RepoOf(root)))];

    private string? RepoOf(string root)
    {
        try
        {
            return GitHubOutput.RepoName(GitHubOrigin(git.CheckRoot(root)))?.ToLowerInvariant();
        }
        catch (Exception e) when (e is ArgumentException or GitFailedException)
        {
            return null; // the folder is gone, has no origin, or one elsewhere
        }
    }

    public GitHubSidebarPulls BranchPulls(string root, string? repo, IReadOnlyList<FromPage.GitHubPlace>? places)
    {
        root = git.CheckRoot(root);
        var origin = GitHubOrigin(root);
        if (!string.Equals(OriginName(origin), repo, StringComparison.OrdinalIgnoreCase))
        {
            throw new ArgumentException("This repository's origin changed.");
        }
        var asked = GitHubBranchPullQuery.Asked(places);
        var json = Checked(root, origin, GitHubBranchPullQuery.Arguments(OriginName(origin), GitHubBranchPullQuery.BranchesOf(asked)), null);
        return GitHubBranchPullQuery.Parse(json, asked, (place, head) => TipOf(place) == head);
    }

    /// <summary>A local branch's newest commit; null when the branch isn't there.</summary>
    private string? TipOf(FromPage.GitHubPlace place)
    {
        try
        {
            return GitView.Text(git, git.CheckRoot(place.Root), GitCommands.RevParse, GitCommands.Verify, GitCommands.QuietLong, LocalBranches + place.Branch).Trim();
        }
        catch (GitFailedException)
        {
            return null;
        }
    }
}

/// <summary>What GitHub is asked about the sidebar's pull requests, and its answer as the page's records.</summary>
internal static class GitHubBranchPullQuery
{
    /// <summary>The most places asked about at once: more terminals in worktrees than that aren't looked at in a sidebar.</summary>
    internal const int MaxPlaces = 30;
    private const string MineField = "mine";
    private const string NewestField = "b";
    private const string OpenField = "o";

    /// <summary>GitHub's field names that only this question has.</summary>
    private static class Fields
    {
        public const string Decision = "reviewDecision";
        public const string Requests = "reviewRequests";
        public const string LatestReviews = "latestOpinionatedReviews";
    }

    private const string PullFields = """
        fragment P on PullRequest {
          number title state isDraft url headRefName baseRefName headRefOid isCrossRepository mergeable reviewDecision
          reviewRequests { totalCount }
          latestOpinionatedReviews(first: 10) { nodes { author { login } state } }
          checks: commits(last: 1) { nodes { commit { statusCheckRollup { state contexts(first: 100) { totalCount nodes {
            ... on CheckRun { name conclusion status checkSuite { workflowRun { workflow { name } } } }
            ... on StatusContext { context state }
          } } } } } }
        }
        """;

    /// <summary>The places a question is about: each once, no more than <see cref="MaxPlaces"/>.</summary>
    internal static IReadOnlyList<FromPage.GitHubPlace> Asked(IReadOnlyList<FromPage.GitHubPlace>? places) =>
        [.. (places ?? []).Where(p => !string.IsNullOrWhiteSpace(p.Root) && !string.IsNullOrWhiteSpace(p.Branch)).Distinct().Take(MaxPlaces)];

    internal static IReadOnlyList<string> BranchesOf(IReadOnlyList<FromPage.GitHubPlace> places) => [.. places.Select(p => p.Branch).Distinct(StringComparer.Ordinal)];

    internal static IReadOnlyList<string> Arguments(string repo, IReadOnlyList<string> branches)
    {
        var parts = repo.Split('/');
        var args = new List<string> { GitHubWords.Api, GitHubPullQuery.GraphQl, GitHubWords.Field, "query=" + Query(branches.Count),
            GitHubWords.Field, $"q=repo:{repo} is:pr is:open author:@me sort:created-desc" };
        if (branches.Count > 0)
        {
            args.AddRange([GitHubWords.Field, "owner=" + parts[0], GitHubWords.Field, "name=" + parts[1]]);
        }
        for (var i = 0; i < branches.Count; i++)
        {
            args.AddRange([GitHubWords.Field, $"{Alias(NewestField, i)}={branches[i]}"]);
        }
        return args;
    }

    private static string Alias(string field, int i) => field + i.ToString(CultureInfo.InvariantCulture);

    /// <summary>
    /// Two fields a branch, its open pull requests and its newest: many closed ones, or forks with a branch of that name,
    /// would hide an open one in a single list. The name goes in as a variable, never into the question's text.
    /// </summary>
    private static string Query(int branches)
    {
        var all = Enumerable.Range(0, branches).ToList();
        var variables = branches > 0 ? ", $owner: String!, $name: String!" + string.Concat(all.Select(i => $", ${Alias(NewestField, i)}: String!")) : "";
        var fields = string.Join('\n', all.SelectMany(i => new[] { Field(OpenField, i, "states: OPEN, first: 10"), Field(NewestField, i, "first: 5") }));
        var repository = branches > 0 ? $"repository(owner: $owner, name: $name) {{ {fields} }}" : "";
        return $"query($q: String!{variables}) {{ {MineField}: search(type: ISSUE, query: $q, first: 30) {{ nodes {{ ...P }} }} {repository} }}\n{PullFields}";
    }

    private static string Field(string field, int i, string which) =>
        $"{Alias(field, i)}: pullRequests(headRefName: ${Alias(NewestField, i)}, {which}, orderBy: {{field: CREATED_AT, direction: DESC}}) {{ nodes {{ ...P }} }}";

    /// <param name="stillAt">Whether a local branch is still at a commit: a pull request that's over belongs to its branch only until the branch goes on.</param>
    internal static GitHubSidebarPulls Parse(string json, IReadOnlyList<FromPage.GitHubPlace> places, Func<FromPage.GitHubPlace, string, bool> stillAt)
    {
        var data = JsonNode.Parse(json)?[GitHubPullQuery.Fields.Data] ?? throw new JsonException("GitHub returned no pull requests.");
        var mine = GitHubPullQuery.Nodes(data[MineField]).Select(Pull).ToList();
        var repository = data[GitHubPullQuery.Fields.Repository];
        // The user's own come last, for one that newer forks with a branch of that name kept out of the lists.
        var ownMine = Own(data[MineField]).ToList();
        var found = BranchesOf(places).Select((branch, i) => (branch, Pulls: Own(repository?[Alias(OpenField, i)]).Concat(Own(repository?[Alias(NewestField, i)]))
                .Concat(ownMine.Where(p => p.Branch == branch)).ToList()))
            .ToDictionary(b => b.branch, b => b.Pulls, StringComparer.Ordinal);
        var ofPlaces = places.Select(place => (Place: place, Pull: OfPlace(found[place.Branch], place, stillAt))).Where(p => p.Pull is not null).ToList();
        return new([.. mine.Concat(ofPlaces.Select(p => p.Pull!)).DistinctBy(p => p.Number)], [.. mine.Select(p => p.Number)],
            [.. ofPlaces.Select(p => new GitHubBranchPull(p.Place.Root, p.Place.Branch, p.Pull!.Number))]);
    }

    /// <summary>The repository's own: a fork's branch only has the same name.</summary>
    private static IEnumerable<GitHubSidebarPull> Own(JsonNode? pulls) => GitHubPullQuery.Nodes(pulls).Where(p => !GitHubPullQuery.IsFork(p)).Select(Pull);

    /// <summary>
    /// A place's pull request: its branch's open one, else the newest; not one that's over from before the branch's name was
    /// used again.
    /// </summary>
    private static GitHubSidebarPull? OfPlace(List<GitHubSidebarPull> pulls, FromPage.GitHubPlace place, Func<FromPage.GitHubPlace, string, bool> stillAt) =>
        pulls.Find(IsOpen) ?? pulls.Find(p => stillAt(place, p.HeadCommit));

    private static bool IsOpen(GitHubSidebarPull pull) => pull.State is GitHubLinkStates.Open or GitHubLinkStates.Draft;

    private static GitHubSidebarPull Pull(JsonNode pull)
    {
        var rollup = GitHubPullQuery.LastCommit(pull, GitHubPullQuery.Fields.Checks)?[GitHubPullQuery.Fields.Rollup];
        var contexts = rollup?[GitHubPullQuery.Fields.Contexts];
        var review = ReviewOf(pull);
        return new(GitHubPullQuery.NumberOf(pull), GitHubPullQuery.Text(pull, GitHubWords.TitleField), GitHubPullQuery.StateOf(pull), GitHubPullQuery.Text(pull, GitHubWords.Url),
            GitHubPullQuery.Text(pull, GitHubPullQuery.Fields.HeadBranch), GitHubPullQuery.Text(pull, GitHubPullQuery.Fields.BaseBranch), GitHubPullQuery.Text(pull, GitHubPullQuery.Fields.HeadCommit),
            GitHubPullQuery.IsConflicting(pull), GitHubPullQuery.IsMergeUnknown(pull), contexts?[GitHubPullQuery.Fields.TotalCount].AsInt() ?? 0, GitHubPullQuery.RollupState(rollup),
            [.. GitHubPullQuery.Nodes(contexts).Select(GitHubPullQuery.Check)], review, ReviewersOf(pull, review));
    }

    /// <summary>GitHub's decision; it makes none where no review is required, so there the reviews given and asked for say it.</summary>
    private static string? ReviewOf(JsonNode pull) => pull[Fields.Decision].AsText() switch
    {
        "APPROVED" => GitHubReviewDecisions.Approved,
        "CHANGES_REQUESTED" => GitHubReviewDecisions.ChangesRequested,
        "REVIEW_REQUIRED" => GitHubReviewDecisions.Waiting,
        _ => ReviewersOf(pull, GitHubReviewDecisions.ChangesRequested).Count > 0 ? GitHubReviewDecisions.ChangesRequested
            : pull[Fields.Requests]?[GitHubPullQuery.Fields.TotalCount].AsInt() > 0 ? GitHubReviewDecisions.Waiting
            : ReviewersOf(pull, GitHubReviewDecisions.Approved).Count > 0 ? GitHubReviewDecisions.Approved : null,
    };

    /// <summary>Who gave a review: GitHub's words for one are the decision's own in capitals.</summary>
    private static List<string> ReviewersOf(JsonNode pull, string? review) => [.. GitHubPullQuery.Nodes(pull[Fields.LatestReviews])
        .Where(r => string.Equals(r[GitHubWords.State].AsText(), review, StringComparison.OrdinalIgnoreCase)).Select(GitHubPullQuery.Login).Where(l => l.Length > 0)];
}
