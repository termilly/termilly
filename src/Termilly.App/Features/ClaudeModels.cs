using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// The models Claude Code offers this account, for every model picker. The page asks as it starts: it hears the ones
/// kept from last time at once, and Claude Code is asked again once per start, so a new model shows without an update.
/// </summary>
internal sealed class ClaudeModelsHandler(PageChannel page, IClaudeModelSource source, ClaudeModelCache cache) : IMessageHandler
{
    private readonly Lock _lock = new();
    private IReadOnlyList<ClaudeModel>? _models;
    private Task? _asking;

    public void Register(MessageRouter router) => router.On<FromPage.ClaudeModelsAsk>(_ => Task.Run(Send));

    private void Send()
    {
        lock (_lock)
        {
            _models ??= cache.Read();
            _asking ??= AskClaude();
        }
        page.Post(new ToPage.ClaudeModelList(_models));
    }

    private async Task AskClaude()
    {
        if (ClaudeAgentsPoller.FindClaude() is not { } claude || await source.AskAsync(claude).ConfigureAwait(false) is not { } models)
        {
            return;
        }
        lock (_lock)
        {
            _models = models;
        }
        cache.Save(models);
        page.Post(new ToPage.ClaudeModelList(models));
    }
}
