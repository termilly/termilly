using System.Globalization;

namespace Termilly.Desktop;

/// <summary>
/// The command line WebView2's browser starts with. The page keeps its timers while its window is minimized: the browser
/// otherwise lets a hidden page's timers run once a second, and chained ones once a minute after five minutes, and
/// terminals read their output on such a chain. Measured minimized: 12 timer turns in 5 seconds against 950, and a
/// 150,000-line command that left the terminal at line 4,035 with the rest waiting in the page (16.5 MB, not moving)
/// against one read as fast as in a shown window. A minimized window at rest uses no more CPU for it. Low memory (Settings › Appearance) keeps the graphics card out of it
/// altogether: measured with 9 full terminals, no VRAM at all and about 160 MB less RAM, as the GPU process stays small.
/// The page then draws terminals on the CPU too (js/gpu.js), since WebGL without a GPU is emulated on the CPU and costs
/// more memory than the plain renderer.
/// </summary>
internal static class BrowserArguments
{
    private const string TimersKeepTime = "--disable-background-timer-throttling";
    private const string NoGpu = "--disable-gpu";
    private const string DevToolsPort = "--remote-debugging-port=";
    /// <summary>The card to draw on, as "high,low" in decimal (other forms leave the page without WebGL).</summary>
    private const string Adapter = "--use-adapter-luid=";

    /// <summary>
    /// The arguments; <paramref name="devToolsPort"/> only in Debug builds' live tests, <paramref name="card"/> when
    /// <see cref="DrawingCard"/> asks for one.
    /// </summary>
    public static string For(bool lowMemory, int? devToolsPort, GraphicsCardId? card = null)
    {
        var args = new List<string>();
        if (devToolsPort is { } port)
        {
            args.Add($"{DevToolsPort}{port}");
        }
        args.Add(TimersKeepTime);
        if (lowMemory)
        {
            args.Add(NoGpu);
        }
        else if (card is { } id)
        {
            args.Add(string.Create(CultureInfo.InvariantCulture, $"{Adapter}{id.HighPart},{id.LowPart}"));
        }
        return string.Join(' ', args);
    }
}
