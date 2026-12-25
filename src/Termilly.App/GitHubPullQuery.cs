using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Termilly.Desktop.Features;
using Termilly.Shared;

namespace Termilly.Desktop;

/// <summary>
/// What GitHub is asked about pull requests, and its answers as the page's records. GraphQL rather than gh pr list and
/// gh pr view: those read every comment to count them, and can't say how many pull requests there are.
/// </summary>
internal static class GitHubPullQuery
{
    internal const int PageSize = 50;
    internal const string GraphQl = "graphql";
    /// <summary>gh api's flag for a value that isn't text.</summary>
    private const string TypedField = "-F";
    private const string PullQualifier = "is:pr";
    private const string NewestFirst = "sort:created-desc";

    private const string ListQuery = """
        query($q: String!, $first: Int!, $after: String) {
          search(type: ISSUE, query: $q, first: $first, after: $after) {
            issueCount
            pageInfo { hasNextPage endCursor }
            nodes { ... on PullRequest {
              number title state isDraft url createdAt headRefName baseRefName isCrossRepository
              author { login } headRepositoryOwner { login } comments { totalCount } viewerLatestReviewRequest { id }
              closingIssuesReferences(first: 10) { nodes { number url repository { nameWithOwner } } }
              commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
            } }
          }
        }
        """;

    private const string PullQuery = """
        query($owner: String!, $name: String!, $number: Int!) {
          repository(owner: $owner, name: $name) {
            mergeCommitAllowed squashMergeAllowed rebaseMergeAllowed
            pullRequest(number: $number) {
              number title state isDraft url createdAt body headRefName baseRefName headRefOid baseRefOid isCrossRepository
              mergeable changedFiles author { login } headRepositoryOwner { login }
              closingIssuesReferences(first: 10) { nodes { number url repository { nameWithOwner } } }
              comments(last: 100) { nodes { author { login } body createdAt } }
              reviews(last: 100) { nodes { author { login } body state submittedAt } }
              commits(last: 100) { totalCount nodes { commit { oid messageHeadline committedDate author { name user { login } } } } }
              checks: commits(last: 1) { nodes { commit { statusCheckRollup { state contexts(first: 100) { totalCount nodes {
                ... on CheckRun { name conclusion status startedAt completedAt detailsUrl checkSuite { workflowRun { workflow { name } } } }
                ... on StatusContext { context state targetUrl }
              } } } } } }
            }
          }
        }
        """;

    /// <summary>GitHub's field names.</summary>
    internal static class Fields
    {
        public const string Data = "data";
        public const string Search = "search";
        public const string IssueCount = "issueCount";
        public const string PageInfo = "pageInfo";
        public const string HasNextPage = "hasNextPage";
        public const string EndCursor = "endCursor";
        public const string Nodes = "nodes";
        public const string TotalCount = "totalCount";
        public const string Repository = "repository";
        public const string PullRequest = "pullRequest";
        public const string IsDraft = "isDraft";
        public const string HeadBranch = "headRefName";
        public const string BaseBranch = "baseRefName";
        public const string HeadCommit = "headRefOid";
        public const string BaseCommit = "baseRefOid";
        public const string HeadOwner = "headRepositoryOwner";
        public const string IsFork = "isCrossRepository";
        public const string ReviewRequest = "viewerLatestReviewRequest";
        public const string Closes = "closingIssuesReferences";
        public const string Commits = "commits";
        public const string Commit = "commit";
        public const string Rollup = "statusCheckRollup";
        public const string Contexts = "contexts";
        public const string Checks = "checks";
        public const string Mergeable = "mergeable";
        public const string ChangedFiles = "changedFiles";
        public const string Reviews = "reviews";
        public const string SubmittedAt = "submittedAt";
        public const string Hash = "oid";
        public const string Subject = "messageHeadline";
        public const string CommittedDate = "committedDate";
        public const string Conclusion = "conclusion";
        public const string StartedAt = "startedAt";
        public const string CompletedAt = "completedAt";
        public const string DetailsUrl = "detailsUrl";
        public const string TargetUrl = "targetUrl";
        public const string Context = "context";
        public const string CheckSuite = "checkSuite";
        public const string WorkflowRun = "workflowRun";
        public const string Workflow = "workflow";
    }

    /// <summary>GitHub's words for what's compared here.</summary>
    private static class Words
    {
        public const string Conflicting = "CONFLICTING";
        public const string Unknown = "UNKNOWN";
        public const string Commented = "COMMENTED";
        public const string PendingReview = "PENDING";
    }

    private static readonly HashSet<string> Passed = new(StringComparer.OrdinalIgnoreCase) { "SUCCESS" };
    private static readonly HashSet<string> Failed = new(StringComparer.OrdinalIgnoreCase) { "FAILURE", "ERROR", "TIMED_OUT", "STARTUP_FAILURE", "ACTION_REQUIRED" };
    private static readonly HashSet<string> Neither = new(StringComparer.OrdinalIgnoreCase) { "SKIPPED", "NEUTRAL", "CANCELLED", "STALE" };

    internal static IReadOnlyList<string> ListArguments(string repo, string filter, string? search, string? after)
    {
        var words = string.Join(' ', new[] { $"repo:{repo}", PullQualifier, Qualifiers(filter), GitHubIssueSearch.SearchWords(search), NewestFirst }.Where(w => w.Length > 0));
        var args = new List<string> { GitHubWords.Api, GraphQl, GitHubWords.Field, "query=" + ListQuery, GitHubWords.Field, "q=" + words,
            TypedField, "first=" + PageSize.ToString(CultureInfo.InvariantCulture) };
        if (!string.IsNullOrEmpty(after))
        {
            args.AddRange([GitHubWords.Field, "after=" + after]);
        }
        return args;
    }

    private static string Qualifiers(string filter) => filter switch
    {
        GitHubPullFilters.Open => "is:open",
        GitHubPullFilters.Merged => "is:merged",
        GitHubPullFilters.Closed => "is:closed is:unmerged",
        GitHubPullFilters.Mine => "is:open author:@me",
        GitHubPullFilters.Review => "is:open review-requested:@me",
        _ => throw new ArgumentException("Unknown pull request filter."),
    };

    internal static IReadOnlyList<string> PullArguments(string repo, string number)
    {
        var parts = repo.Split('/');
        return [GitHubWords.Api, GraphQl, GitHubWords.Field, "query=" + PullQuery, GitHubWords.Field, "owner=" + parts[0], GitHubWords.Field, "name=" + parts[1],
            TypedField, "number=" + number];
    }

    internal static GitHubPullPage ParsePage(string json)
    {
        var search = JsonNode.Parse(json)?[Fields.Data]?[Fields.Search] ?? throw new JsonException("GitHub returned no pull requests.");
        var info = search[Fields.PageInfo];
        return new(search[Fields.IssueCount].AsInt() ?? 0, info?[Fields.HasNextPage].AsBool() == true ? info[Fields.EndCursor].AsText() : null,
            [.. Nodes(search).Select(Row)]);
    }

    private static GitHubPullRow Row(JsonNode pull) => new(NumberOf(pull), Text(pull, GitHubWords.TitleField), StateOf(pull), Login(pull), Text(pull, GitHubWords.CreatedAt),
        Text(pull, GitHubWords.Url), HeadOf(pull), Text(pull, Fields.BaseBranch), IsFork(pull), pull[GitHubWords.Comments]?[Fields.TotalCount].AsInt() ?? 0,
        pull[Fields.ReviewRequest] is not null, RollupState(LastCommit(pull, Fields.Commits)?[Fields.Rollup]), Closes(pull));

    internal static GitHubPull ParsePull(string json)
    {
        var repo = JsonNode.Parse(json)?[Fields.Data]?[Fields.Repository];
        var pull = repo?[Fields.PullRequest] ?? throw new JsonException("GitHub returned no pull request.");
        var rollup = LastCommit(pull, Fields.Checks)?[Fields.Rollup];
        return new(NumberOf(pull), Text(pull, GitHubWords.TitleField), StateOf(pull), Login(pull), Text(pull, GitHubWords.CreatedAt), Text(pull, GitHubWords.Url),
            Text(pull, GitHubWords.BodyField), Text(pull, Fields.HeadBranch), HeadOf(pull), Text(pull, Fields.BaseBranch), Text(pull, Fields.HeadCommit), Text(pull, Fields.BaseCommit),
            IsFork(pull), IsConflicting(pull), pull[Fields.ChangedFiles].AsInt() ?? 0, pull[Fields.Commits]?[Fields.TotalCount].AsInt() ?? 0,
            rollup?[Fields.Contexts]?[Fields.TotalCount].AsInt() ?? 0, RollupState(rollup), Closes(pull), WaysOf(repo), Posts(pull), [.. Nodes(pull[Fields.Commits]).Select(n => Commit(n[Fields.Commit]))],
            [.. Nodes(rollup?[Fields.Contexts]).Select(Check)]);
    }

    /// <summary>The ways the repository's settings let a pull request in.</summary>
    private static List<string> WaysOf(JsonNode repo)
    {
        var ways = new List<string>();
        foreach (var (field, way) in new[] { ("mergeCommitAllowed", GitHubMergeWays.Merge), ("squashMergeAllowed", GitHubMergeWays.Squash), ("rebaseMergeAllowed", GitHubMergeWays.Rebase) })
        {
            if (repo[field].AsBool() == true)
            {
                ways.Add(way);
            }
        }
        return ways;
    }

    /// <summary>
    /// The comments and reviews, oldest first. A review that says nothing of its own is left out: it only holds comments
    /// on lines, which are on GitHub; so is one still being written.
    /// </summary>
    private static List<GitHubPullPost> Posts(JsonNode pull)
    {
        var comments = Nodes(pull[GitHubWords.Comments]).Select(c => new GitHubPullPost(Login(c), Text(c, GitHubWords.BodyField), Text(c, GitHubWords.CreatedAt), null));
        var reviews = Nodes(pull[Fields.Reviews])
            .Where(r => r[GitHubWords.State].AsText() != Words.PendingReview && (Text(r, GitHubWords.BodyField).Length > 0 || r[GitHubWords.State].AsText() != Words.Commented))
            .Select(r => new GitHubPullPost(Login(r), Text(r, GitHubWords.BodyField), Text(r, Fields.SubmittedAt),
                Array.Find(GitHubReviewStates.All, s => s.Equals(r[GitHubWords.State].AsText(), StringComparison.OrdinalIgnoreCase))));
        return [.. comments.Concat(reviews).OrderBy(p => p.CreatedAt, StringComparer.Ordinal)];
    }

    private static GitHubPullCommit Commit(JsonNode? commit)
    {
        var author = commit?[GitHubWords.Author];
        return new(Text(commit, Fields.Hash), Text(commit, Fields.Subject), author?[GitHubWords.User]?[GitHubWords.Login].AsText() ?? Text(author, GitHubWords.Name),
            Text(commit, Fields.CommittedDate));
    }

    /// <summary>A check: a workflow's job ("CI / linux"), or a status another service set.</summary>
    internal static GitHubPullCheck Check(JsonNode check)
    {
        if (check[Fields.Context].AsText() is { } context)
        {
            return new(context, CheckState(Text(check, GitHubWords.State)), check[Fields.TargetUrl].AsText(), null);
        }
        var workflow = check[Fields.CheckSuite]?[Fields.WorkflowRun]?[Fields.Workflow]?[GitHubWords.Name].AsText();
        var name = Text(check, GitHubWords.Name);
        return new(workflow is null ? name : $"{workflow} / {name}", CheckState(Text(check, Fields.Conclusion)), check[Fields.DetailsUrl].AsText(),
            Seconds(check[Fields.StartedAt].AsText(), check[Fields.CompletedAt].AsText()));
    }

    /// <summary>A check's conclusion, or a commit's state, as one of <see cref="GitHubCheckStates"/>; none yet is running.</summary>
    private static string CheckState(string said) => Passed.Contains(said) ? GitHubCheckStates.Passing
        : Failed.Contains(said) ? GitHubCheckStates.Failing
        : Neither.Contains(said) ? GitHubCheckStates.Other : GitHubCheckStates.Running;

    /// <summary>All of a commit's checks together; null when none ran.</summary>
    internal static string? RollupState(JsonNode? rollup) => rollup?[GitHubWords.State].AsText() is { } said ? CheckState(said) : null;

    private static int? Seconds(string? from, string? to) =>
        DateTimeOffset.TryParse(from, CultureInfo.InvariantCulture, out var start) && DateTimeOffset.TryParse(to, CultureInfo.InvariantCulture, out var end) && end >= start
            ? (int)(end - start).TotalSeconds : null;

    internal static string StateOf(JsonNode pull)
    {
        var state = Text(pull, GitHubWords.State).ToLowerInvariant();
        return state == GitHubLinkStates.Open && pull[Fields.IsDraft].AsBool() == true ? GitHubLinkStates.Draft : state;
    }

    private static string HeadOf(JsonNode pull) => IsFork(pull) && pull[Fields.HeadOwner]?[GitHubWords.Login].AsText() is { } owner
        ? $"{owner}:{Text(pull, Fields.HeadBranch)}" : Text(pull, Fields.HeadBranch);

    internal static bool IsFork(JsonNode pull) => pull[Fields.IsFork].AsBool() == true;
    internal static bool IsConflicting(JsonNode pull) => pull[Fields.Mergeable].AsText() == Words.Conflicting;
    /// <summary>GitHub works conflicts out in the background, after a push or a merge: until then it doesn't know.</summary>
    internal static bool IsMergeUnknown(JsonNode pull) => pull[Fields.Mergeable].AsText() == Words.Unknown;
    private static List<GitHubClosedIssue> Closes(JsonNode pull) => [.. Nodes(pull[Fields.Closes])
        .Select(i => new GitHubClosedIssue(NumberOf(i), Text(i[Fields.Repository], GitHubWords.RepoName), Text(i, GitHubWords.Url)))];
    internal static JsonNode? LastCommit(JsonNode pull, string field) => Nodes(pull[field]).LastOrDefault()?[Fields.Commit];
    internal static int NumberOf(JsonNode node) => node[GitHubWords.Number].AsInt() ?? throw new JsonException("GitHub returned something without a number.");
    internal static string Login(JsonNode node) => node[GitHubWords.Author]?[GitHubWords.Login].AsText() ?? ""; // a deleted account
    internal static string Text(JsonNode? node, string field) => node?[field].AsText() ?? "";
    /// <summary>A connection's items; one the user may not see comes as null, and is left out.</summary>
    internal static IEnumerable<JsonNode> Nodes(JsonNode? connection) => (connection?[Fields.Nodes] as JsonArray ?? []).OfType<JsonNode>();
}
