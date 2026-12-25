namespace Termilly.Desktop.Messaging;

internal static partial class FromPage
{
    internal sealed record GitHubRuns(string? RequestId = null, string? Remote = null, string? Root = null, string? Branch = null) : IPageMessage
    {
        public static string Type => "github:runs";
    }

    internal sealed record GitHubRunJobs(string? RequestId = null, string? Remote = null, string? Root = null, long RunId = 0) : IPageMessage
    {
        public static string Type => "github:runJobs";
    }

    internal sealed record GitHubFailedLog(string? RequestId = null, string? Remote = null, string? Root = null, long RunId = 0, long? JobId = null) : IPageMessage
    {
        public static string Type => "github:failedLog";
    }

    internal sealed record GitHubRerunFailed(string? RequestId = null, string? Remote = null, string? Root = null, long RunId = 0) : IPageMessage
    {
        public static string Type => "github:rerunFailed";
    }

    /// <summary>The user gives Termilly a star (js/giftstar.js).</summary>
    internal sealed record GitHubStar(string? RequestId = null) : IPageMessage
    {
        public static string Type => "github:star";
    }

    internal sealed record GitHubStatus(string? RequestId = null, string? Root = null) : IPageMessage
    {
        public static string Type => "github:status";
    }

    internal sealed record GitHubIssues(string? RequestId = null, string? Root = null, string State = "open", string? Search = null, int Page = 1) : IPageMessage
    {
        public static string Type => "github:issues";
    }

    internal sealed record GitHubIssue(string? RequestId = null, string? Root = null, int Number = 0) : IPageMessage
    {
        public static string Type => "github:issue";
    }

    internal sealed record GitHubIssueAct(string? RequestId = null, string? Root = null, int Number = 0, string? Action = null, string? Body = null) : IPageMessage
    {
        public static string Type => "github:issueAct";
    }

    internal sealed record GitHubPrFor(string? RequestId = null, string? Root = null, string? Branch = null) : IPageMessage
    {
        public static string Type => "github:prFor";
    }

    internal sealed record GitHubPrCreate(string? RequestId = null, string? Root = null, string? Base = null,
        string? Head = null, string? Title = null, string? Body = null, bool Draft = false) : IPageMessage
    {
        public static string Type => "github:prCreate";
    }

    /// <summary>A page of the repository's pull requests: the first, or the one after a page's Next.</summary>
    internal sealed record GitHubPulls(string? RequestId = null, string? Root = null, string Filter = "open", string? Search = null, string? After = null) : IPageMessage
    {
        public static string Type => "github:pulls";
    }

    /// <summary>A folder of a repository and the branch there: two clones can have different commits on one branch.</summary>
    internal sealed record GitHubPlace(string Root, string Branch);

    /// <summary>Which repository on GitHub each folder's origin names now, read from git alone.</summary>
    internal sealed record GitHubOrigins(string? RequestId = null, IReadOnlyList<string>? Roots = null) : IPageMessage
    {
        public static string Type => "github:origins";
    }

    /// <param name="Repo">The repository the page takes the folder for: an origin changed since is an error.</param>
    /// <summary>The user's open pull requests in a repository and those of the branches named, for the sidebar (js/pullstatus.js).</summary>
    internal sealed record GitHubBranchPulls(string? RequestId = null, string? Root = null, string? Repo = null, IReadOnlyList<GitHubPlace>? Places = null) : IPageMessage
    {
        public static string Type => "github:branchPulls";
    }

    internal sealed record GitHubPull(string? RequestId = null, string? Root = null, int Number = 0) : IPageMessage
    {
        public static string Type => "github:pull";
    }

    /// <summary>A pull request's newest commit and its base's, to have here before its changes are shown or checked out.</summary>
    internal sealed record GitHubPullFetch(string? RequestId = null, string? Root = null, string? Head = null, string? Base = null) : IPageMessage
    {
        public static string Type => "github:pullFetch";
    }

    internal sealed record GitHubPullComment(string? RequestId = null, string? Root = null, int Number = 0, string? Body = null) : IPageMessage
    {
        public static string Type => "github:pullComment";
    }

    internal sealed record GitHubPullMerge(string? RequestId = null, string? Root = null, int Number = 0, string? Way = null, string? Head = null) : IPageMessage
    {
        public static string Type => "github:pullMerge";
    }
}

internal static partial class ToPage
{
    internal sealed record GitHubResult(string? RequestId, object? Data, string? Error) : IHostMessage
    {
        public static string Type => "github:result";
    }
}
