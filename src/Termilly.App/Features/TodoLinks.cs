using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;
using Termilly.Shared;

namespace Termilly.Desktop.Features;

/// <summary>How an issue or pull request is, as a task's page says it.</summary>
internal static class GitHubLinkStates
{
    public const string Open = "open";
    public const string Draft = "draft";
    public const string Closed = "closed";
    public const string Merged = "merged";
}

/// <summary>
/// What the GitHub issues and pull requests in a task are about (js/todogithub.js): asked through the GitHub CLI, as
/// its issues are made (TodoIssues), so a private repository's show too and Termilly keeps no token.
/// </summary>
internal sealed partial class TodoLinks(PageChannel page, IProcessRunner runner) : IMessageHandler
{
    private const string Title = "title";
    private const string State = "state";
    private const string Comments = "comments";
    private const string Draft = "draft";
    private const string PullRequest = "pull_request";
    private const string MergedAt = "merged_at";

    public void Register(MessageRouter router) => router.On<FromPage.TodoLinkInfo>(InfoAsync);

    internal async Task InfoAsync(FromPage.TodoLinkInfo message)
    {
        var info = new ToPage.TodoLinkInfo(message.RequestId);
        if (EndpointOf(message.Url) is { } endpoint)
        {
            try
            {
                var answer = await runner.RunAsync(new ProcessRequest(GitHub.Program, [GitHubWords.Api, endpoint])).ConfigureAwait(false);
                info = answer.Succeeded ? Read(message.RequestId, answer.Text) : info;
            }
            catch (Exception e) when (e is ProgramMissingException or ProcessTimeoutException)
            {
                // No GitHub CLI, or no network: the address stays a link and nothing more.
            }
        }
        page.Post(info);
    }

    /// <summary>GitHub's own address for an issue or pull request; null for any other. Its pull requests are issues there too.</summary>
    internal static string? EndpointOf(string url) =>
        Address().Match(url) is { Success: true } m ? $"repos/{m.Groups["repo"].Value}/issues/{m.Groups["number"].Value}" : null;

    internal static ToPage.TodoLinkInfo Read(string? requestId, string json)
    {
        try
        {
            return JsonNode.Parse(json) is JsonObject issue && issue[Title].AsText() is { } title
                ? new ToPage.TodoLinkInfo(requestId, title, StateOf(issue), issue[Comments].AsInt() ?? 0)
                : new ToPage.TodoLinkInfo(requestId);
        }
        catch (JsonException)
        {
            return new ToPage.TodoLinkInfo(requestId);
        }
    }

    private static string StateOf(JsonObject issue) =>
        (issue[PullRequest] as JsonObject)?[MergedAt].AsText() is not null ? GitHubLinkStates.Merged
        : issue[State].AsText() != GitHubLinkStates.Open ? GitHubLinkStates.Closed
        : issue[Draft].AsBool() == true ? GitHubLinkStates.Draft
        : GitHubLinkStates.Open;

    [GeneratedRegex(@"^https://github\.com/(?<repo>[\w-]+/(?!\.{1,2}/)[\w.-]+)/(?:issues|pull)/(?<number>\d{1,9})(?:[/?#].*)?$", RegexOptions.ECMAScript)]
    private static partial Regex Address();
}
