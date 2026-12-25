using System.Text.Json;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

internal sealed class GitHubHandler(PageChannel page, IGitHub github, IGitHubPulls pulls, IGitHubBranchPulls branchPulls, IGitHubStar star) : IMessageHandler
{
    public void Register(MessageRouter router)
    {
        RegisterChecks(router);
        RegisterPulls(router);
        router.On<FromPage.GitHubStar>(m => Answer(m.RequestId, star.Give));
        router.On<FromPage.GitHubStatus>(m => Answer(m.RequestId, () => github.Status(m.Root ?? "")));
        router.On<FromPage.GitHubIssues>(m => Answer(m.RequestId, () => github.Issues(m.Root ?? "", m.State, m.Search, m.Page)));
        router.On<FromPage.GitHubIssue>(m => Answer(m.RequestId, () => github.Issue(m.Root ?? "", m.Number)));
        router.On<FromPage.GitHubIssueAct>(m => Answer(m.RequestId, () =>
        {
            github.IssueAct(m.Root ?? "", m.Number, m.Action, m.Body);
            return null;
        }));
        router.On<FromPage.GitHubPrFor>(m => Answer(m.RequestId, () => github.PrFor(m.Root ?? "", m.Branch)));
        router.On<FromPage.GitHubPrCreate>(m => Answer(m.RequestId, () => github.PrCreate(m.Root ?? "", m)));
    }

    private void RegisterChecks(MessageRouter router)
    {
        router.On<FromPage.GitHubRuns>(m => Answer(m.RequestId, () => github.Runs(LocalRoot(m.Remote, m.Root), m.Branch)));
        router.On<FromPage.GitHubRunJobs>(m => Answer(m.RequestId, () => github.RunJobs(LocalRoot(m.Remote, m.Root), m.RunId)));
        router.On<FromPage.GitHubFailedLog>(m => Answer(m.RequestId, () => github.FailedLog(LocalRoot(m.Remote, m.Root), m.RunId, m.JobId)));
        router.On<FromPage.GitHubRerunFailed>(m => Answer(m.RequestId, () =>
        {
            github.RerunFailed(LocalRoot(m.Remote, m.Root), m.RunId);
            return null;
        }));
    }

    private void RegisterPulls(MessageRouter router)
    {
        router.On<FromPage.GitHubPulls>(m => Answer(m.RequestId, () => pulls.Pulls(m.Root ?? "", m.Filter, m.Search, m.After)));
        router.On<FromPage.GitHubOrigins>(m => Answer(m.RequestId, () => branchPulls.Origins(m.Roots)));
        router.On<FromPage.GitHubBranchPulls>(m => Answer(m.RequestId, () => branchPulls.BranchPulls(m.Root ?? "", m.Repo, m.Places)));
        router.On<FromPage.GitHubPull>(m => Answer(m.RequestId, () => pulls.Pull(m.Root ?? "", m.Number)));
        router.On<FromPage.GitHubPullFetch>(m => Answer(m.RequestId, () => pulls.FetchPull(m.Root ?? "", m.Head, m.Base)));
        router.On<FromPage.GitHubPullComment>(m => Answer(m.RequestId, () =>
        {
            pulls.CommentOnPull(m.Root ?? "", m.Number, m.Body);
            return null;
        }));
        router.On<FromPage.GitHubPullMerge>(m => Answer(m.RequestId, () =>
        {
            pulls.MergePull(m.Root ?? "", m.Number, m.Way, m.Head);
            return null;
        }));
    }

    private static string LocalRoot(string? remote, string? root) => remote is null ? root ?? "" : throw new ArgumentException("GitHub checks work on this computer's repositories.");

    private void Answer(string? requestId, Func<object?> work) => _ = Task.Run(() =>
    {
        object? data = null;
        string? error = null;
        try
        {
            data = work();
        }
        catch (Exception e) when (Storage.IsFileError(e) || e is ArgumentException or InvalidOperationException or JsonException)
        {
            error = e.Message;
        }
        page.Post(new ToPage.GitHubResult(requestId, data, error));
    });
}
