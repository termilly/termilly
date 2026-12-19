namespace Termilly.Desktop;

/// <summary>A graphics card as Windows names it while it runs (its LUID): the same card gets another one after a restart.</summary>
internal readonly record struct GraphicsCardId(uint LowPart, int HighPart);

/// <summary>A card with screens plugged into it, and how many.</summary>
internal sealed record ScreenCard(GraphicsCardId Id, int Screens);

/// <summary>The graphics cards as Windows sees them now.</summary>
internal interface IGraphicsCards
{
    /// <summary>Whether this session is shown through Remote Desktop rather than on the PC's own screens.</summary>
    bool InRemoteSession { get; }

    /// <summary>The real cards (not Remote Desktop's or a virtual screen's) with screens plugged in.</summary>
    IReadOnlyList<ScreenCard> WithScreens();
}

/// <summary>
/// The card the browser should draw on. At the desk the browser already picks the card the main screen is on. Inside
/// Remote Desktop it picks whatever card Windows offers the remote session, and keeps it for as long as it runs, so a
/// Termilly started remotely drew on the PC's integrated chip after the user came back to screens on another card: each
/// frame was copied between the cards, and the chip's memory is system RAM. There, the card the screens are plugged into
/// is asked for instead.
/// </summary>
internal static class DrawingCard
{
    /// <summary>The card to ask for, or null to leave it to the browser as before (the cards aren't read at the desk).</summary>
    public static GraphicsCardId? Pick(IGraphicsCards graphics)
    {
        if (!graphics.InRemoteSession)
        {
            return null;
        }
        var cards = graphics.WithScreens();
        if (cards.Count == 0)
        {
            return null;
        }
        var most = cards.Max(card => card.Screens);
        var leaders = cards.Where(card => card.Screens == most).ToList();
        return leaders.Count == 1 ? leaders[0].Id : null; // screens split evenly: no card is the obvious one
    }
}
