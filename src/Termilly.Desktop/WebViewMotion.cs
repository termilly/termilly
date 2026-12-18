using System.Runtime.InteropServices;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;

namespace Termilly.Desktop;

/// <summary>A WebView2 page told whether to reduce motion through the browser's own media emulation, on its window's thread.</summary>
internal sealed class WebViewMotion(CoreWebView2 core, Dispatcher dispatcher) : IMotionPage
{
    private const string SetMedia = "Emulation.setEmulatedMedia";
    private const string Reduce = "reduce";
    private const string NoPreference = "no-preference";

    public void ReduceMotion(bool reduce) => dispatcher.InvokeAsync(() => SendAsync(reduce));

    private async Task SendAsync(bool reduce)
    {
        try
        {
            await core.CallDevToolsProtocolMethodAsync(SetMedia, MediaFor(reduce));
        }
        catch (Exception e) when (e is InvalidOperationException or ObjectDisposedException or COMException)
        {
            // its window closed meanwhile: there's no page left to tell
        }
    }

    /// <summary>The emulation's parameters: prefers-reduced-motion only, the rest of the media as the browser has it.</summary>
    internal static string MediaFor(bool reduce) =>
        $$"""{"features":[{"name":"prefers-reduced-motion","value":"{{(reduce ? Reduce : NoPreference)}}"}]}""";
}
