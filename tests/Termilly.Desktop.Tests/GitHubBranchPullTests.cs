using System.IO;
using System.Text.Json;
using Termilly.Desktop.Services;
using Termilly.Desktop.Messaging;

namespace Termilly.Desktop.Tests;

/// <summary>The sidebar's pull requests (GitHubBranchPulls.cs): what GitHub is asked for a repository, and its answer read.</summary>
public sealed class GitHubBranchPullTests
{
    private static readonly FromPage.GitHubPlace Fix = new("W:/a", "fix");
    private static readonly FromPage.GitHubPlace OtherClone = new("W:/b", "fix");

    private static string Pull(int number, string state = "OPEN", string more = "") =>
        $$$"""{"number":{{{number}}},"title":"T{{{number}}}","state":"{{{state}}}","url":"u","headRefName":"fix","baseRefName":"main","headRefOid":"c{{{number}}}"{{{more}}} }""";

    private static GitHubSidebarPulls Parse(string mine, string branch, Func<FromPage.GitHubPlace, string, bool>? stillAt = null, string open = "") => GitHubBranchPullQuery.Parse(
        $$$"""{"data":{"mine":{"nodes":[{{{mine}}}]},"repository":{"o0":{"nodes":[{{{open}}}]},"b0":{"nodes":[{{{branch}}}]} } } }""", [Fix, OtherClone], stillAt ?? ((_, _) => false));

    [Fact]
    public void A_branch_name_is_a_variable_never_part_of_the_question()
    {
        const string odd = "x\") { evil }";
        var args = GitHubBranchPullQuery.Arguments("a/b", [odd, "fix"]);
        var query = args.Single(a => a.StartsWith("query=", StringComparison.Ordinal));
        Assert.DoesNotContain("evil", query, StringComparison.Ordinal);
        Assert.Contains("b1: pullRequests(headRefName: $b1", query, StringComparison.Ordinal);
        Assert.Contains("o1: pullRequests(headRefName: $b1, states: OPEN", query, StringComparison.Ordinal);
        Assert.Contains("b0=" + odd, args);
        Assert.Contains("q=repo:a/b is:pr is:open author:@me sort:created-desc", args);
    }

    [Fact]
    public void Without_branches_only_the_users_own_are_asked_for()
    {
        var args = GitHubBranchPullQuery.Arguments("a/b", []);
        Assert.DoesNotContain(args, a => a.Contains("repository(owner", StringComparison.Ordinal) || a.StartsWith("owner=", StringComparison.Ordinal));
        Assert.Equal([Fix, OtherClone], GitHubBranchPullQuery.Asked([Fix, new("W:/a", " "), OtherClone, Fix]));
        Assert.Equal(["fix"], GitHubBranchPullQuery.BranchesOf([Fix, OtherClone]));
        Assert.Equal(GitHubBranchPullQuery.MaxPlaces, GitHubBranchPullQuery.Asked([.. Enumerable.Range(0, 99).Select(i => new FromPage.GitHubPlace("W:/a", $"b{i}"))]).Count);
        Assert.Empty(GitHubBranchPullQuery.Asked(null));
    }

    [Fact]
    public void A_branch_has_its_open_pull_request_not_a_newer_closed_one_or_a_forks()
    {
        var fork = Pull(9, more: ""","isCrossRepository":true""");
        var found = Parse(Pull(7), $"{fork},{Pull(8, "CLOSED")},{Pull(7)}", (_, _) => true);
        Assert.Equal([new GitHubBranchPull("W:/a", "fix", 7), new GitHubBranchPull("W:/b", "fix", 7)], found.Branches);
        Assert.Equal([7], found.Mine);
        Assert.Equal([7], found.Pulls.Select(p => p.Number));
    }

    [Fact]
    public void An_open_one_older_than_the_newest_five_is_found() =>
        Assert.Equal([2, 2], Parse("", Pull(8, "CLOSED"), (_, _) => true, open: Pull(2)).Branches.Select(b => b.Number));

    [Fact]
    public void The_users_own_open_one_is_found_behind_any_number_of_forks()
    {
        var forks = string.Join(',', Enumerable.Range(20, 10).Select(i => Pull(i, more: ""","isCrossRepository":true""")));
        Assert.Equal([2, 2], Parse(Pull(2), forks, open: forks).Branches.Select(b => b.Number));
        Assert.Empty(Parse(Pull(2, more: ""","isCrossRepository":true"""), forks, open: forks).Branches);
        Assert.Empty(Parse(Pull(2).Replace("\"headRefName\":\"fix\"", "\"headRefName\":\"other\"", StringComparison.Ordinal), forks, open: forks).Branches);
    }

    [Fact]
    public void A_folders_repository_is_read_from_its_origin_each_time()
    {
        var folder = Directory.CreateTempSubdirectory("termilly-origins-");
        try
        {
            var root = folder.FullName;
            TestServices.Git.Text(root, "init", "-q");
            var pulls = new GitHub(new ProcessRunner(), TestServices.GitRunner);
            Assert.Null(pulls.Origins([root]).Single().Repo);
            TestServices.Git.Text(root, "remote", "add", "origin", "https://github.com/Ann/Shop.git");
            Assert.Equal([new GitHubFolder(root, "ann/shop"), new GitHubFolder(root + "-gone", null)], pulls.Origins([root, root + "-gone"]));
            TestServices.Git.Text(root, "remote", "set-url", "origin", "git@github.com:bo/shop.git");
            Assert.Equal("bo/shop", pulls.Origins([root]).Single().Repo);
            // Changed since the page looked: another repository's answer would land under the old name.
            Assert.Throws<ArgumentException>(() => pulls.BranchPulls(root, "ann/shop", []));
            TestServices.Git.Text(root, "remote", "set-url", "origin", "https://example.com/ann/shop.git");
            Assert.Null(pulls.Origins([root]).Single().Repo);
        }
        finally
        {
            foreach (var file in folder.EnumerateFiles("*", SearchOption.AllDirectories))
            {
                file.Attributes = FileAttributes.Normal; // git makes its objects read-only
            }
            folder.Delete(recursive: true);
        }
    }

    [Fact]
    public void A_merged_one_counts_only_while_the_branch_is_still_at_its_commit()
    {
        Assert.Equal([new GitHubBranchPull("W:/b", "fix", 5)], Parse("", Pull(5, "MERGED"), (place, head) => place == OtherClone && head == "c5").Branches);
        Assert.Empty(Parse("", Pull(5, "MERGED")).Branches);
    }

    [Fact]
    public void Checks_conflicts_and_the_draft_are_read()
    {
        var pull = Parse(Pull(3, more: """
            ,"isDraft":true,"mergeable":"CONFLICTING","checks":{"nodes":[{"commit":{"statusCheckRollup":{"state":"FAILURE","contexts":{"totalCount":2,"nodes":[
              {"name":"linux","conclusion":"FAILURE","checkSuite":{"workflowRun":{"workflow":{"name":"CI"}}}},{"context":"cla","state":"SUCCESS"}]}}}}]}
            """), "").Pulls[0];
        Assert.Equal(("draft", true, 2, "failing"), (pull.State, pull.Conflicts, pull.CheckCount, pull.CheckState));
        Assert.Equal([("CI / linux", "failing"), ("cla", "passing")], pull.Checks.Select(c => (c.Name, c.State)));
    }

    [Theory]
    [InlineData(""" "reviewDecision":"APPROVED","latestOpinionatedReviews":{"nodes":[{"author":{"login":"ann"},"state":"APPROVED"},{"author":{"login":"bo"},"state":"CHANGES_REQUESTED"}]} """, "approved", "ann")]
    [InlineData(""" "reviewDecision":"REVIEW_REQUIRED","latestOpinionatedReviews":{"nodes":[{"author":{"login":"ann"},"state":"APPROVED"}]} """, "waiting", "")]
    [InlineData(""" "reviewDecision":null,"latestOpinionatedReviews":{"nodes":[{"author":{"login":"ann"},"state":"CHANGES_REQUESTED"}]} """, "changes_requested", "ann")]
    [InlineData(""" "reviewDecision":null,"reviewRequests":{"totalCount":1} """, "waiting", "")]
    [InlineData(""" "reviewDecision":null,"reviewRequests":{"totalCount":0} """, null, "")]
    public void The_review_is_GitHubs_decision_or_what_reviewers_said_where_it_makes_none(string more, string? review, string reviewers)
    {
        var pull = Parse(Pull(3, more: "," + more), "").Pulls[0];
        Assert.Equal((review, reviewers), (pull.Review, string.Join(',', pull.Reviewers)));
    }

    [Theory]
    [InlineData("MERGEABLE", false, false)]
    [InlineData("CONFLICTING", true, false)]
    [InlineData("UNKNOWN", false, true)]
    public void Conflicts_GitHub_still_works_out_are_unknown(string mergeable, bool conflicts, bool unknown)
    {
        var pull = Parse(Pull(3, more: $",\"mergeable\":\"{mergeable}\""), "").Pulls[0];
        Assert.Equal((conflicts, unknown), (pull.Conflicts, pull.MergeUnknown));
    }

    [Fact]
    public void An_answer_without_data_is_an_error() => Assert.Throws<JsonException>(() => GitHubBranchPullQuery.Parse("{}", [], (_, _) => false));
}
