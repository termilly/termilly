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
    public void AfterSendingToANewAgentIsOneOfTheOffered()
    {
        Assert.Equal(SettingValues.AfterSending.Stay, new AgentSettings().Normalize().AfterSending);
        Assert.Equal(SettingValues.AfterSending.Keep, new AgentSettings { AfterSending = SettingValues.AfterSending.Keep }.Normalize().AfterSending);
        Assert.Equal(SettingValues.AfterSending.Stay, new AgentSettings { AfterSending = "leave" }.Normalize().AfterSending);
    }

    [Fact]
    public void UncommittedFilesGoAlongUntilLeftOut()
    {
        Assert.True(new AgentSettings().Normalize().CopyUncommitted);
        Assert.False(new AgentSettings { CopyUncommitted = false }.Normalize().CopyUncommitted);
    }

    [Fact]
    public void AMergeLeavesTheWorktreeUntilSettingsSayOtherwise()
    {
        var settings = new AgentSettings().Normalize();
        Assert.Equal(SettingValues.AfterMerge.Keep, settings.AfterMerge);
        Assert.Equal(SettingValues.MergeKind.Merge, settings.MergeKind);
        Assert.Equal(SettingValues.FinishSuggest.Last, settings.FinishSuggest);
        Assert.False(settings.DraftPullRequests);
        Assert.False(settings.UpdateBeforeMerge);
        Assert.Equal(SettingValues.AgentWorktreeLimit.Default, settings.WorktreeLimit);
    }

    [Fact]
    public void AChildsDoneCardIsInItsParentsChatUntilSettingsSayOtherwise()
    {
        Assert.Equal(SettingValues.ChildCard.Parent, new AgentSettings().Normalize().ChildCard);
        Assert.Equal(SettingValues.ChildCard.Both, new AgentSettings { ChildCard = SettingValues.ChildCard.Both }.Normalize().ChildCard);
        Assert.Equal(SettingValues.ChildCard.Parent, new AgentSettings { ChildCard = "nowhere" }.Normalize().ChildCard);
    }

    /// <summary>The two switches there were before become the one choice, as they were set.</summary>
    [Theory]
    [InlineData(false, true, SettingValues.AfterMerge.Keep)]
    [InlineData(true, false, SettingValues.AfterMerge.Remove)]
    [InlineData(true, true, SettingValues.AfterMerge.RemoveBranch)]
    public void TheOldSwitchesBecomeWhatAMergeLeaves(bool removes, bool deletes, string after)
    {
        var settings = new AgentSettings { MergeRemovesWorktree = removes, MergeDeletesBranch = deletes }.Normalize();
        Assert.Equal(after, settings.AfterMerge);
        Assert.Equal(after, (settings with { MergeRemovesWorktree = false }).Normalize().AfterMerge);
    }

    [Fact]
    public void FinishChoicesAreOnesTheCardHas()
    {
        var settings = new AgentSettings
        {
            MergeKind = "octopus", AfterMerge = "burn", FinishSuggest = "push",
            FinishLast = new Dictionary<string, string> { ["/r/a"] = SettingValues.FinishRoute.Review, ["/r/b"] = "nowhere", [""] = SettingValues.FinishRoute.Merge },
        }.Normalize();
        Assert.Equal(SettingValues.MergeKind.Merge, settings.MergeKind);
        Assert.Equal(SettingValues.AfterMerge.Keep, settings.AfterMerge);
        Assert.Equal(SettingValues.FinishSuggest.Last, settings.FinishSuggest);
        Assert.Equal(new Dictionary<string, string> { ["/r/a"] = SettingValues.FinishRoute.Review }, settings.FinishLast);
    }

    /// <summary>The reviewer last picked, by repository: only agents Termilly starts, with a model and effort that fit.</summary>
    [Fact]
    public void ARemembersReviewerIsOneTheCardCanStart()
    {
        var settings = new AgentSettings
        {
            FinishReviewer = new Dictionary<string, AgentPick>
            {
                ["/r/a"] = new("codex", "gpt-5.5", "high"),
                ["/r/b"] = new("vim", "", ""),
                ["/r/c"] = new("claude", new string('m', 300), "hard; rm"),
                [""] = new("claude", "", ""),
            },
        }.Normalize();
        Assert.Equal(new Dictionary<string, AgentPick> { ["/r/a"] = new("codex", "gpt-5.5", "high"), ["/r/c"] = new("claude", "", "") }, settings.FinishReviewer);
    }

    [Fact]
    public void Guides_keep_only_known_kinds_with_their_text_and_the_default_they_were_made_from()
    {
        var settings = new AgentSettings
        {
            Guides = new Dictionary<string, GuideEdit>
            {
                [SettingValues.GuideKind.Worktree] = new("Commit when you finish.", 1),
                ["unknown"] = new("x", 1),
                [SettingValues.GuideKind.Worker] = new(new string('a', SettingValues.GuideText.MaxLength + 1), 1),
                [SettingValues.GuideKind.Reviewer] = null!,
            },
        }.Normalize();
        Assert.Equal(new Dictionary<string, GuideEdit> { [SettingValues.GuideKind.Worktree] = new("Commit when you finish.", 1) }, settings.Guides);
        Assert.Empty(new AgentSettings().Normalize().Guides!);
    }
}
