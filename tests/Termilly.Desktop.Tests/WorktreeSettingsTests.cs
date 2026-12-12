namespace Termilly.Desktop.Tests;

/// <summary>The settings of agents' worktrees keep only what the app can use.</summary>
public class WorktreeSettingsTests
{
    [Fact]
    public void BranchNamesNeedAPlaceForTheTask()
    {
        Assert.Equal("alex/{task}", new AgentSettings { BranchNames = "  alex/{task} " }.Normalize().BranchNames);
        Assert.Null(new AgentSettings { BranchNames = "feature/" }.Normalize().BranchNames);
        Assert.Null(new AgentSettings { BranchNames = "  " }.Normalize().BranchNames);
        Assert.Null(new AgentSettings { BranchNames = new string('a', 90) + "{task}" }.Normalize().BranchNames);
    }

    [Fact]
    public void TheLimitIsOneOfTheOffered()
    {
        Assert.Equal(0, new AgentSettings { WorktreeLimit = 0 }.Normalize().WorktreeLimit);
        Assert.Equal(SettingValues.AgentWorktreeLimit.Default, new AgentSettings { WorktreeLimit = 7 }.Normalize().WorktreeLimit);
    }

    [Fact]
    public void AMergeLeavesTheWorktreeUntilSettingsSayOtherwise()
    {
        var settings = new AgentSettings().Normalize();
        Assert.False(settings.MergeRemovesWorktree);
        Assert.True(settings.MergeDeletesBranch);
        Assert.Equal(SettingValues.AgentWorktreeLimit.Default, settings.WorktreeLimit);
    }
}
