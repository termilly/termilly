using System.Windows;

namespace Termilly.Desktop.Tests;

/// <summary>The browser's arguments (timers while minimized, Low memory) and when a window's WebView2 may give memory back.</summary>
public sealed class MemoryTests
{
    private const string TimersKeepTime = "--disable-background-timer-throttling";

    [Fact]
    public void The_page_keeps_its_timers_while_minimized()
    {
        Assert.Equal(TimersKeepTime, BrowserArguments.For(lowMemory: false, devToolsPort: null));
        Assert.Equal($"--remote-debugging-port=9301 {TimersKeepTime}", BrowserArguments.For(lowMemory: false, devToolsPort: 9301));
    }

    [Fact]
    public void Low_memory_starts_the_browser_without_the_gpu()
    {
        Assert.Equal($"{TimersKeepTime} --disable-gpu", BrowserArguments.For(lowMemory: true, devToolsPort: null));
        Assert.Equal($"--remote-debugging-port=9301 {TimersKeepTime} --disable-gpu", BrowserArguments.For(lowMemory: true, devToolsPort: 9301));
    }

    [Theory]
    [InlineData(true, WindowState.Normal, false)]
    [InlineData(true, WindowState.Maximized, false)]
    [InlineData(true, WindowState.Minimized, true)]
    [InlineData(false, WindowState.Normal, true)]
    public void A_window_minimized_or_hidden_is_out_of_sight(bool visible, WindowState state, bool outOfSight) =>
        Assert.Equal(outOfSight, BackgroundMemory.OutOfSight(visible, state));
}
