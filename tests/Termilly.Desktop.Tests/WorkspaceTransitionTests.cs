namespace Termilly.Desktop.Tests;

/// <summary>How going to another workspace moves: Slide until another way is picked, and never one Termilly doesn't have.</summary>
public sealed class WorkspaceTransitionTests
{
    [Fact]
    public void Switching_is_animated_and_slides_by_default()
    {
        var look = new InterfaceSettings().Normalize();

        Assert.Equal((true, SettingValues.WorkspaceTransition.Slide), (look.WorkspaceAnimation, look.WorkspaceTransition));
    }

    [Theory]
    [InlineData("zoom", "zoom")]
    [InlineData("fade", "fade")]
    [InlineData("sideways", "sideways")]
    [InlineData("spin", "slide")]
    [InlineData("", "slide")]
    public void Only_a_known_way_is_kept(string saved, string expected) =>
        Assert.Equal(expected, (new InterfaceSettings { WorkspaceTransition = saved }).Normalize().WorkspaceTransition);

    [Fact]
    public void Turned_off_it_keeps_the_way_picked()
    {
        var look = new InterfaceSettings { WorkspaceAnimation = false, WorkspaceTransition = SettingValues.WorkspaceTransition.Zoom }.Normalize();

        Assert.Equal((false, SettingValues.WorkspaceTransition.Zoom), (look.WorkspaceAnimation, look.WorkspaceTransition));
    }
}
