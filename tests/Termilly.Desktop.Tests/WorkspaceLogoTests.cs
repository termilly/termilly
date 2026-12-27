namespace Termilly.Desktop.Tests;

/// <summary>The colours of the logo in the Workspaces bar: ones picked are kept, unknown ones are the logo as drawn.</summary>
public sealed class WorkspaceLogoTests
{
    [Fact]
    public void Every_choice_is_kept() =>
        Assert.All(SettingValues.WorkspaceLogo.All, colours =>
            Assert.Equal(colours, new InterfaceSettings { WorkspaceLogo = colours }.Normalize().WorkspaceLogo));

    [Theory]
    [InlineData("rainbow")]
    [InlineData("")]
    public void An_unknown_one_is_as_drawn(string colours) =>
        Assert.Equal(SettingValues.WorkspaceLogo.Original, new InterfaceSettings { WorkspaceLogo = colours }.Normalize().WorkspaceLogo);

    [Fact]
    public void It_starts_as_drawn() => Assert.Equal(SettingValues.WorkspaceLogo.Original, new InterfaceSettings().WorkspaceLogo);
}
