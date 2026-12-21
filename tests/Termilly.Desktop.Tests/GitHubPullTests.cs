using System.IO;
using System.Text.Json;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Tests;

/// <summary>The Git window's pull requests (GitHubPulls.cs, GitHubPullQuery.cs): what GitHub is asked, and its answers read.</summary>
public sealed class GitHubPullTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "termilly-pulls-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (!Directory.Exists(_root))
        {
            return;
        }
        foreach (var file in Directory.EnumerateFiles(_root, "*", SearchOption.AllDirectories))
        {
            File.SetAttributes(file, FileAttributes.Normal);
        }
        Directory.Delete(_root, recursive: true);
    }

    [Theory]
    [InlineData("open", "is:open")]
    [InlineData("merged", "is:merged")]
    [InlineData("closed", "is:closed is:unmerged")]
    [InlineData("mine", "is:open author:@me")]
    [InlineData("review", "is:open review-requested:@me")]
    public void Each_filter_asks_this_repository_only(string filter, string qualifiers)
    {
        var args = GitHubPullQuery.ListArguments("a/b", filter, "tray repo:x/y #12", null);
        Assert.Contains($"q=repo:a/b is:pr {qualifiers} tray 12 sort:created-desc", args);
        Assert.DoesNotContain(args, a => a.StartsWith("after=", StringComparison.Ordinal));
        Assert.Contains("after=abc", GitHubPullQuery.ListArguments("a/b", filter, null, "abc"));
        Assert.Throws<ArgumentException>(() => GitHubPullQuery.ListArguments("a/b", "all", null, null));
    }

    [Fact]
    public void A_list_page_reads_forks_reviews_and_checks()
    {
        var page = GitHubPullQuery.ParsePage("""
            {"data":{"search":{"issueCount":7,"pageInfo":{"hasNextPage":true,"endCursor":"next"},"nodes":[
              {"number":71,"title":"Tray","state":"OPEN","isDraft":false,"url":"u","createdAt":"c","headRefName":"fix-tray","baseRefName":"main","isCrossRepository":true,
               "author":{"login":"mkovac"},"headRepositoryOwner":{"login":"mkovac"},"comments":{"totalCount":2},"viewerLatestReviewRequest":{"id":"x"},
               "closingIssuesReferences":{"nodes":[{"number":70,"url":"i","repository":{"nameWithOwner":"other/repo"}}]},"commits":{"nodes":[{"commit":{"statusCheckRollup":{"state":"PENDING"}}}]}},
              {"number":70,"title":"Mine","state":"OPEN","isDraft":true,"headRefName":"mine","baseRefName":"main","isCrossRepository":false,"author":null,
               "headRepositoryOwner":{"login":"a"},"viewerLatestReviewRequest":null,"commits":{"nodes":[{"commit":{"statusCheckRollup":null}}]}}]}}}
            """);
        Assert.Equal((7, "next"), (page.Total, page.Next));
        var (fork, draft) = (page.Pulls[0], page.Pulls[1]);
        Assert.Equal(("mkovac:fix-tray", true, true, "running", 2), (fork.Head, fork.Fork, fork.NeedsReview, fork.Checks, fork.Comments));
        Assert.Equal([new GitHubClosedIssue(70, "other/repo", "i")], fork.Closes);
        Assert.Equal(("mine", "draft", "", false, null), (draft.Head, draft.State, draft.Author, draft.NeedsReview, draft.Checks));
        Assert.Throws<JsonException>(() => GitHubPullQuery.ParsePage("{}"));
    }

    [Fact]
    public void A_pull_request_reads_its_posts_in_order_its_checks_and_the_ways_to_merge()
    {
        var pull = GitHubPullQuery.ParsePull("""
            {"data":{"repository":{"mergeCommitAllowed":true,"squashMergeAllowed":false,"rebaseMergeAllowed":true,"pullRequest":{
              "number":73,"title":"Fix","state":"OPEN","headRefName":"fix","baseRefName":"main","headRefOid":"aaaa","baseRefOid":"bbbb","mergeable":"CONFLICTING","changedFiles":2,
              "comments":{"nodes":[{"author":{"login":"b"},"body":"Later","createdAt":"2026-12-03T00:00:00Z"}]},
              "reviews":{"nodes":[
                {"author":{"login":"c"},"body":"","state":"APPROVED","submittedAt":"2026-12-02T00:00:00Z"},
                {"author":{"login":"c"},"body":"","state":"COMMENTED","submittedAt":"2026-12-01T00:00:00Z"},
                {"author":{"login":"c"},"body":"Draft","state":"PENDING","submittedAt":null}]},
              "commits":{"totalCount":1,"nodes":[{"commit":{"oid":"aaaa","messageHeadline":"Fix it","committedDate":"d","author":{"name":"Ann","user":null}}}]},
              "checks":{"nodes":[{"commit":{"statusCheckRollup":{"state":"FAILURE","contexts":{"totalCount":101,"nodes":[
                {"name":"linux","conclusion":"SUCCESS","startedAt":"2026-12-01T10:00:00Z","completedAt":"2026-12-01T10:02:05Z","detailsUrl":"u","checkSuite":{"workflowRun":{"workflow":{"name":"CI"}}}},
                {"name":"mac","conclusion":null,"startedAt":"2026-12-01T10:00:00Z","completedAt":null,"checkSuite":{"workflowRun":null}},
                {"context":"license/cla","state":"FAILURE","targetUrl":"t"},
                {"name":"docs","conclusion":"SKIPPED"}]}}}}]}}}}}
            """);
        Assert.Equal([("c", "approved"), ("b", null)], pull.Posts.Select(p => (p.Author, p.Review)));
        Assert.Equal(["merge", "rebase"], pull.MergeWays);
        Assert.True(pull.Conflicts);
        Assert.Equal((101, "failing"), (pull.CheckCount, pull.CheckState));
        Assert.Equal("Ann", pull.Commits[0].Author);
        Assert.Equal([new("CI / linux", "passing", "u", 125), new("mac", "running", null, null), new("license/cla", "failing", "t", null), new GitHubPullCheck("docs", "other", null, null)], pull.Checks);
    }

    [Fact]
    public void A_merge_names_its_way_and_the_commit_the_user_saw()
    {
        const string head = "0123456789abcdef0123456789abcdef01234567";
        Assert.Equal(["pr", "merge", "73", "--squash", "--match-head-commit", head], GitHub.MergeArguments(73, "squash", head));
        Assert.Throws<ArgumentException>(() => GitHub.MergeArguments(73, "admin", head));
        Assert.Throws<ArgumentException>(() => GitHub.MergeArguments(73, "merge", "--admin"));
    }

    [Fact]
    public void Fetching_brings_the_commits_without_a_branch_and_finds_where_the_changes_start()
    {
        var (origin, other, repo) = (Path.Combine(_root, "origin.git"), Path.Combine(_root, "other"), Path.Combine(_root, "repo"));
        Directory.CreateDirectory(_root);
        Git(_root, "init", "-q", "--bare", "-b", "main", origin);
        Git(_root, "init", "-q", "-b", "main", other);
        Git(other, "remote", "add", "origin", origin);
        var start = Commit(other, "a.txt", "one");
        Git(other, "push", "-q", "origin", "main");
        Git(_root, "clone", "-q", origin, repo);
        // The pull request, and its base gone on since it started.
        Git(other, "checkout", "-q", "-b", "fix");
        var head = Commit(other, "b.txt", "two");
        Git(other, "push", "-q", "origin", "HEAD:refs/pull/73/head");
        Git(other, "checkout", "-q", "main");
        var baseCommit = Commit(other, "c.txt", "three");
        Git(other, "push", "-q", "origin", "main");
        var branches = Git(repo, "branch", "-a");

        var pulls = new GitHub(new ProcessRunner(), TestServices.GitRunner);
        Assert.Equal(new GitHubPullRange(head, start), pulls.FetchPull(repo, head, baseCommit));
        Assert.Equal(["b.txt"], GitView.Commit(repo, head, TestServices.GitRunner, start).Files.Select(f => f.Path));
        Assert.Equal(branches, Git(repo, "branch", "-a"));
        Assert.Throws<ArgumentException>(() => pulls.FetchPull(repo, "--upload-pack=x", baseCommit));
        // Here already: nothing is asked of origin again.
        Git(repo, "remote", "set-url", "origin", Path.Combine(_root, "gone"));
        Assert.Equal(start, pulls.FetchPull(repo, head, baseCommit).Since);
    }

    private static string Git(string folder, params string[] args) => TestServices.Git.Text(folder, args);

    private static string Commit(string folder, string file, string text)
    {
        File.WriteAllText(Path.Combine(folder, file), text);
        Git(folder, "add", file);
        Git(folder, "-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-q", "-m", text);
        return Git(folder, "rev-parse", "HEAD").Trim();
    }
}
