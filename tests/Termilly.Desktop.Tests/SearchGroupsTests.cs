namespace Termilly.Desktop.Tests;

/// <summary>What search's results are listed under: a choice is kept, an unknown one is the workspace.</summary>
public sealed class SearchGroupsTests
{
    [Fact]
    public void Every_choice_is_kept() =>
        Assert.All(SettingValues.SearchGroups.All, by =>
            Assert.Equal(by, new InterfaceSettings { SearchGroups = by }.Normalize().SearchGroups));

    [Theory]
    [InlineData("elsewhere")]
    [InlineData("")]
    public void An_unknown_choice_is_the_workspace(string by) =>
        Assert.Equal(SettingValues.SearchGroups.Workspace, new InterfaceSettings { SearchGroups = by }.Normalize().SearchGroups);
}
