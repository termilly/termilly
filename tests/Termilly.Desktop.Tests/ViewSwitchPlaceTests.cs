namespace Termilly.Desktop.Tests;

/// <summary>Where the Tiles / Focus switch is: a place picked is kept, an unknown one is the toolbar.</summary>
public sealed class ViewSwitchPlaceTests
{
    [Fact]
    public void Every_place_is_kept() =>
        Assert.All(SettingValues.ViewSwitchPlace.All, place =>
            Assert.Equal(place, new InterfaceSettings { ViewSwitchPlace = place }.Normalize().ViewSwitchPlace));

    [Theory]
    [InlineData("elsewhere")]
    [InlineData("")]
    public void An_unknown_place_is_the_toolbar(string place) =>
        Assert.Equal(SettingValues.ViewSwitchPlace.Toolbar, new InterfaceSettings { ViewSwitchPlace = place }.Normalize().ViewSwitchPlace);
}
