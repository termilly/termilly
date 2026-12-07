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
    [InlineData(null, "Newer.")]
    [InlineData("My own way.", "My own way.")]
    public void A_newer_default_reaches_the_brief_of_a_member_you_did_not_edit(string? instructions, string given)
    {
        var defaults = new TeamDefaults(new Dictionary<string, IReadOnlyList<RoleDefault>>
        {
            [TeamRoles.Builder] = [new(1, "1.11.0", "Old."), new(2, "1.12.0", "Newer.")],
        });
        var run = new TeamRun
        {
            Team = new TeamDefinition("mine", "Mine", [new(TeamRoles.Builder, TeamAgents.Claude, "", TeamStarts.PerTask, instructions)], new TeamAsks(), 1, 0, 0),
        };
        var task = new RunTask { Number = 1, Title = "Export", Branch = "team/x-1" };

        var brief = TeamBriefs.For(defaults, run, new RunMember { Role = TeamRoles.Builder }, task);

        Assert.Equal(given + Environment.NewLine + TeamBriefs.Builder(run, task, edited: true), brief);
    }

    [Theory]
    [InlineData(TeamRoles.Orchestrator)]
    [InlineData(TeamRoles.Builder)]
    [InlineData(TeamRoles.Reviewer)]
    [InlineData(TeamRoles.Designer)]
    public void Every_role_has_a_default(string role) => Assert.NotEmpty(TeamDefaults.Ours.Latest(role).Text);

    [Theory]
    [InlineData(TeamRoles.Orchestrator)]
    [InlineData(TeamRoles.Builder)]
    [InlineData(TeamRoles.Reviewer)]
    [InlineData(TeamRoles.Designer)]
    public void Termillys_part_is_what_an_edited_member_is_told_with_words_for_what_differs(string role)
    {
        const string Own = "My way.";
        var run = new TeamRun
        {
            Team = new TeamDefinition("mine", "Mine",
                [new(role, TeamAgents.Claude, "", TeamStarts.PerTask, Own), new(TeamRoles.Builder, "", "", "", "Docs.", Specialist: new("Docs writer", "Docs change"))],
                new TeamAsks(), 1, 0, 0),
            Goal = "Export pages",
            Folder = "D:/notes",
            PlanQuestions = [new PlanQuestion("Which format?", [], "") { Answer = "Markdown" }],
        };
        var task = new RunTask
        {
            Number = 7, Title = "Add the button", Details = "Beside Save", DoneWhen = "A test passes", Branch = "team/x-7", Commit = "abc123",
            Summary = "Added it", Findings = "No test", Answers = ["Which icon? The arrow"],
        };

        var real = TeamBriefs.For(TeamDefaults.Ours, run, new RunMember { Role = role }, task);
        var shown = TeamBriefs.TermillyPart(role)
            .Replace("each specialist's name", "Docs writer").Replace("when to give it a task", "Docs change")
            .Replace("the team's name", run.Team.Name).Replace("the run's goal", run.Goal).Replace("the run's folder", run.Folder)
            .Replace("the task's details", task.Details).Replace("how it's checked", task.DoneWhen)
            .Replace("each question on the plan? your answer", "Which format? Markdown").Replace("the review's findings", task.Findings)
            .Replace("each question asked on the task, with its answer", task.Answers[0])
            .Replace("#N", "#7").Replace("the builder's summary", task.Summary).Replace("the task\"", task.Title + "\"")
            .Replace(": the task" + Environment.NewLine, ": " + task.Title + Environment.NewLine)
            .Replace("branch the branch", "branch " + task.Branch).Replace("commit the commit on", "commit " + task.Commit + " on");

        Assert.Equal(Own + Environment.NewLine + shown, real);
    }

    [Theory]
    [InlineData(TeamRoles.Builder, "  \n ", null)]
    [InlineData(TeamRoles.Builder, "Change only what the task needs, with tests.\r\n", null)]
    [InlineData(TeamRoles.Builder, "My way.", "My way.")]
    [InlineData(TeamRoles.Reviewer, "Change only what the task needs, with tests.", "Change only what the task needs, with tests.")]
    [InlineData("docs-writer", "Change only what the task needs, with tests.", "Change only what the task needs, with tests.")]
    public void Blank_or_default_instructions_are_saved_as_ours(string role, string written, string? saved)
    {
        var team = new TeamDefinition("mine", "Mine", [new(role, TeamAgents.Claude, "", TeamStarts.PerTask, written, 1)], new TeamAsks(), 1, 0, 0);

        var member = TeamDefaults.Ours.AsSaved(team).Members[0];

        Assert.Equal((saved, saved is null ? null : (int?)1), (member.Instructions, member.DefaultVersion));
    }

    [Fact]
    public void The_page_gets_each_roles_default_its_earlier_versions_and_Termillys_part()
    {
        var versions = TeamRoles.All.ToDictionary(r => r, _ => (IReadOnlyList<RoleDefault>)[new(2, "1.12.0", "New."), new(1, "1.11.0", "Old.")]);

        var roles = new TeamDefaults(versions).ForPage();

        Assert.Equal(TeamRoles.All, roles.Select(r => r.Role));
        Assert.All(roles, r =>
        {
            Assert.Equal(new RoleDefault(2, "1.12.0", "New."), r.Current);
            Assert.Equal([new RoleDefault(1, "1.11.0", "Old.")], r.Earlier);
            Assert.Equal(TeamBriefs.TermillyPart(r.Role), r.Termilly);
        });
    }

    [Fact]
    public void Instructions_their_version_and_house_rules_are_saved()
    {
        var team = new TeamDefinition("mine", "Mine", [new(TeamRoles.Builder, TeamAgents.Claude, "sonnet", TeamStarts.PerTask, "My way.", 1)],
            new TeamAsks(), 1, 0, 0, HouseRules: "Be kind.");

        var read = JsonSerializer.Deserialize<TeamDefinition>(JsonSerializer.Serialize(team, TeamJson.Options), TeamJson.Options)!;

        Assert.Equal(("Be kind.", "My way.", 1), (read.HouseRules, read.Members[0].Instructions, read.Members[0].DefaultVersion));
    }
}
