using System.Text;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Tests;

/// <summary>Gift a star, against a gh that only answers here: no test stars anything.</summary>
public sealed class GitHubStarTests
{
    private const string Endpoint = "user/starred/termilly/termilly";

    private static bool Gives(ProcessRequest request) => request.Arguments.Contains("PUT");
    private static bool AsksWho(ProcessRequest request) => request.Arguments.Contains("user");
    private static ProcessResult Says(string text) => new(0, Encoding.UTF8.GetBytes(text), "", false);
    private static ProcessResult Refuses() => new(1, [], "gh: Not Found (HTTP 404)", false);

    [Fact]
    public void A_star_is_given_from_the_account_gh_is_signed_in_to()
    {
        var gh = new FakeGh(r => AsksWho(r) ? Says("rosa\n") : Gives(r) ? Says("") : Refuses());
        Assert.Equal(new GitHubStarGiven(true, false, "rosa"), new GitHubStar(gh).Give());
        Assert.Equal(["api", "--hostname", "github.com", "-X", "PUT", Endpoint], gh.Requests.Single(Gives).Arguments);
    }

    [Fact]
    public void A_star_given_before_is_not_given_again()
    {
        var gh = new FakeGh(r => Says(AsksWho(r) ? "rosa\n" : ""));
        Assert.Equal(new GitHubStarGiven(true, true, "rosa"), new GitHubStar(gh).Give());
        Assert.DoesNotContain(gh.Requests, Gives);
    }

    [Fact]
    public void A_star_given_counts_though_GitHub_does_not_say_whose()
    {
        var gh = new FakeGh(r => AsksWho(r) ? throw new ProcessTimeoutException("gh") : Gives(r) ? Says("") : Refuses());
        Assert.Equal(new GitHubStarGiven(true), new GitHubStar(gh).Give());
    }

    [Fact]
    public void Without_gh_or_its_sign_in_there_is_no_star()
    {
        Assert.Equal(new GitHubStarGiven(false), new GitHubStar(new FakeGh(_ => Refuses())).Give());
        var missing = new FakeGh(_ => throw new ProgramMissingException("gh", new InvalidOperationException()));
        Assert.Equal(new GitHubStarGiven(false), new GitHubStar(missing).Give());
    }

    private sealed class FakeGh(Func<ProcessRequest, ProcessResult> answer) : IProcessRunner
    {
        public List<ProcessRequest> Requests { get; } = [];

        public ProcessResult Run(ProcessRequest request)
        {
            Requests.Add(request);
            return answer(request);
        }

        public Task<ProcessResult> RunAsync(ProcessRequest request, CancellationToken cancel = default) => Task.FromResult(Run(request));
    }
}
