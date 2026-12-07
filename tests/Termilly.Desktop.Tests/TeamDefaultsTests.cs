using System.Text.Json;
using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

public sealed class TeamDefaultsTests
{
    [Fact]
    public void The_latest_version_is_ours_and_older_ones_stay_findable()
    {
        var defaults = new TeamDefaults(new Dictionary<string, IReadOnlyList<RoleDefault>>
        {
            [TeamRoles.Builder] = [new(1, "1.11.0", "Old."), new(2, "1.12.0", "New.")],
        });

        Assert.Equal("New.", defaults.Latest(TeamRoles.Builder).Text);
        Assert.Equal("Old.", defaults.Find(TeamRoles.Builder, 1)?.Text);
        Assert.Null(defaults.Find(TeamRoles.Builder, 3));
    }

    [Theory]
    [InlineData(TeamRoles.Orchestrator)]
    [InlineData(TeamRoles.Builder)]
    [InlineData(TeamRoles.Reviewer)]
    [InlineData(TeamRoles.Designer)]
    public void Every_role_has_a_default(string role) => Assert.NotEmpty(TeamDefaults.Ours.Latest(role).Text);

    [Fact]
    public void Instructions_their_version_and_house_rules_are_saved()
    {
        var team = new TeamDefinition("mine", "Mine", [new(TeamRoles.Builder, TeamAgents.Claude, "sonnet", TeamStarts.PerTask, "My way.", 1)],
            new TeamAsks(), 1, 0, 0, HouseRules: "Be kind.");

        var read = JsonSerializer.Deserialize<TeamDefinition>(JsonSerializer.Serialize(team, TeamJson.Options), TeamJson.Options)!;

        Assert.Equal(("Be kind.", "My way.", 1), (read.HouseRules, read.Members[0].Instructions, read.Members[0].DefaultVersion));
    }
}
