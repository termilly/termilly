using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// Tells the page what kind of computer this is (<see cref="DeviceKinds"/>). Found once, off the page's thread: on a
/// Mac it runs two small programs.
/// </summary>
internal sealed class DeviceHandler(PageChannel page, IDeviceFacts facts) : IMessageHandler
{
    private readonly Lazy<Task<string>> _kind = new(() => Task.Run(() => DeviceKind.Of(facts.Read())));

    public void Register(MessageRouter router) => router.On<FromPage.DeviceAsk>(AnswerAsync);

    private async Task AnswerAsync(FromPage.DeviceAsk _) => page.Post(new ToPage.Device(await _kind.Value.ConfigureAwait(false)));
}
