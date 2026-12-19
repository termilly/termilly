namespace Termilly.Desktop.Tests;

/// <summary>
/// Windows' animations setting reaching the page. The browser reads it once, when it starts: Termilly started inside
/// Remote Desktop (animations off there) kept "reduce motion" after the user came back to the desk, and its spinners
/// stayed still.
/// </summary>
public sealed class MotionTests
{
    [Fact]
    public void Nothing_is_sent_while_the_setting_stays_as_the_browser_read_it()
    {
        var windows = new FakeSetting(animationsOn: true);
        var follower = new MotionFollower(windows);
        var page = new FakePage();
        using var _ = follower.Track(page);

        windows.Change(animationsOn: true);

        Assert.Empty(page.Told);
    }

    [Fact]
    public void Animations_back_on_after_remote_desktop_reach_every_page()
    {
        var windows = new FakeSetting(animationsOn: false);
        var follower = new MotionFollower(windows);
        var main = new FakePage();
        var detached = new FakePage();
        using var a = follower.Track(main);
        using var b = follower.Track(detached);

        windows.Change(animationsOn: true);

        Assert.Equal([false], main.Told);
        Assert.Equal([false], detached.Told);
    }

    [Fact]
    public void A_page_opened_after_a_change_is_told_too()
    {
        var windows = new FakeSetting(animationsOn: false);
        var follower = new MotionFollower(windows);
        windows.Change(animationsOn: true);
        var page = new FakePage();

        using var _ = follower.Track(page);

        Assert.Equal([false], page.Told);
    }

    [Fact]
    public void Once_changed_the_pages_follow_the_setting_both_ways()
    {
        var windows = new FakeSetting(animationsOn: false);
        var follower = new MotionFollower(windows);
        var page = new FakePage();
        using var _ = follower.Track(page);

        windows.Change(animationsOn: true);
        windows.Change(animationsOn: false);

        Assert.Equal([false, true], page.Told);
    }

    [Fact]
    public void A_closed_page_is_told_nothing()
    {
        var windows = new FakeSetting(animationsOn: false);
        var follower = new MotionFollower(windows);
        var page = new FakePage();
        follower.Track(page).Dispose();

        windows.Change(animationsOn: true);

        Assert.Empty(page.Told);
    }

    [Theory]
    [InlineData(true, """{"features":[{"name":"prefers-reduced-motion","value":"reduce"}]}""")]
    [InlineData(false, """{"features":[{"name":"prefers-reduced-motion","value":"no-preference"}]}""")]
    public void The_page_is_told_through_the_browsers_media_emulation(bool reduce, string expected)
    {
        Assert.Equal(expected, WebViewMotion.MediaFor(reduce));
    }

    private sealed class FakeSetting(bool animationsOn) : IMotionSetting
    {
        public bool AnimationsOn { get; private set; } = animationsOn;

        public event Action? Changed;

        public void Change(bool animationsOn)
        {
            AnimationsOn = animationsOn;
            Changed?.Invoke();
        }
    }

    private sealed class FakePage : IMotionPage
    {
        public List<bool> Told { get; } = [];

        public void ReduceMotion(bool reduce) => Told.Add(reduce);
    }
}
