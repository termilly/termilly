using Termilly.Desktop;

namespace Termilly.Core.Tests;

/// <summary>A window grown taller for what it shows (the Schedules window's command box): it stays on its screen.</summary>
public sealed class WindowGrowthTests
{
    // A screen's work area 1000 tall, from 40 down (a bar above it).
    private static readonly VerticalSpan Area = new(40, 1000);

    [Fact]
    public void Room_below_it_grows_down_with_its_top_where_it_was()
    {
        Assert.Equal(new VerticalSpan(100, 700), WindowGrowth.Taller(new VerticalSpan(100, 600), 100, Area));
    }

    [Fact]
    public void No_room_below_moves_it_up_as_far_as_it_needs()
    {
        Assert.Equal(new VerticalSpan(240, 800), WindowGrowth.Taller(new VerticalSpan(400, 600), 200, Area));
    }

    [Fact]
    public void It_grows_no_taller_than_the_screen()
    {
        Assert.Equal(new VerticalSpan(40, 1000), WindowGrowth.Taller(new VerticalSpan(300, 600), 900, Area));
    }

    [Fact]
    public void Already_taller_than_the_screen_it_stays_as_it_is()
    {
        var window = new VerticalSpan(0, 1200);
        Assert.Equal(window, WindowGrowth.Taller(window, 50, Area));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-80)]
    public void Nothing_or_less_to_grow_leaves_it_as_it_is(double by)
    {
        var window = new VerticalSpan(100, 600);
        Assert.Equal(window, WindowGrowth.Taller(window, by, Area));
    }
}
