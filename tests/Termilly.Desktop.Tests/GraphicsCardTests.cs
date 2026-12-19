namespace Termilly.Desktop.Tests;

/// <summary>
/// Which graphics card the browser draws on. Started inside Remote Desktop, the browser picked the card Windows offered
/// the remote session (the Intel chip on a PC whose screens are on an NVIDIA card) and kept it after the user came back
/// to the desk: every frame was copied between cards, and its GPU memory sat in system RAM.
/// </summary>
public sealed class GraphicsCardTests
{
    private const string TimersKeepTime = "--disable-background-timer-throttling";
    private static readonly GraphicsCardId Nvidia = new(LowPart: 68493, HighPart: 0);
    private static readonly GraphicsCardId Intel = new(LowPart: 67521, HighPart: 0);

    [Fact]
    public void At_the_desk_the_browser_picks_its_card_as_before()
    {
        var cards = new FakeCards(remote: false, new ScreenCard(Intel, Screens: 2));
        Assert.Null(DrawingCard.Pick(cards));
        Assert.False(cards.Read); // nothing more to do at start-up
    }

    [Fact]
    public void In_remote_desktop_the_card_the_screens_are_on_is_picked()
    {
        Assert.Equal(Nvidia, DrawingCard.Pick(new FakeCards(remote: true, new ScreenCard(Nvidia, Screens: 2))));
    }

    [Fact]
    public void In_remote_desktop_the_card_with_most_screens_is_picked()
    {
        Assert.Equal(Nvidia, DrawingCard.Pick(new FakeCards(remote: true, new ScreenCard(Intel, Screens: 1), new ScreenCard(Nvidia, Screens: 2))));
    }

    [Fact]
    public void In_remote_desktop_the_browser_picks_as_before_when_no_card_stands_out()
    {
        Assert.Null(DrawingCard.Pick(new FakeCards(remote: true)));
        Assert.Null(DrawingCard.Pick(new FakeCards(remote: true, new ScreenCard(Intel, Screens: 1), new ScreenCard(Nvidia, Screens: 1))));
    }

    [Fact]
    public void The_picked_card_reaches_the_browser_as_its_adapter()
    {
        Assert.Equal($"{TimersKeepTime} --use-adapter-luid=0,68493", BrowserArguments.For(lowMemory: false, devToolsPort: null, card: Nvidia));
        Assert.Equal($"{TimersKeepTime} --use-adapter-luid=7,67521", BrowserArguments.For(lowMemory: false, devToolsPort: null, card: new GraphicsCardId(67521, 7)));
    }

    [Fact]
    public void Low_memory_leaves_the_card_out()
    {
        Assert.Equal($"{TimersKeepTime} --disable-gpu", BrowserArguments.For(lowMemory: true, devToolsPort: null, card: Nvidia));
    }

    private sealed class FakeCards(bool remote, params ScreenCard[] cards) : IGraphicsCards
    {
        public bool Read { get; private set; }

        public bool InRemoteSession => remote;

        public IReadOnlyList<ScreenCard> WithScreens()
        {
            Read = true;
            return cards;
        }
    }
}
