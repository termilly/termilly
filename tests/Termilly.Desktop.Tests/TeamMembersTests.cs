using System.IO;
using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>No members: for handler tests that only save and start teams.</summary>
internal sealed class NoMembers : ITeamMembers
{
    public static readonly NoMembers Instance = new();
    public IReadOnlyList<TeamMember> Members() => [];
    public void SaveMember(TeamMember member) { }
    public void DeleteMember(string id) { }
}

/// <summary>
/// Team members saved once (members.json) and linked from teams: made from today's teams the first time, and a
/// change to one reaching every team it's in, which keeps only when it starts.
/// </summary>
public sealed class TeamMembersTests : IDisposable
{
    private readonly string _dir = Directory.CreateTempSubdirectory("termilly-members-").FullName;
    private readonly LinkedTeams _teams;
    private readonly TeamDefinitionsFile _saved;

    public TeamMembersTests()
    {
        _saved = new TeamDefinitionsFile(Path.Combine(_dir, TeamDefinitionsFile.FileName), TeamDefaults.Ours);
        _teams = new LinkedTeams(_saved, new MemberLibraryFile(Path.Combine(_dir, MemberLibraryFile.FileName)), TeamDefaults.Ours);
    }

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private TeamMember Named(string name) => _teams.Members().Single(m => m.Name == name);

    [Fact]
    public void The_first_members_come_from_todays_teams_one_for_each_different_line()
    {
        var names = _teams.Members().Select(m => m.Name).ToList();

        // Full team's Orchestrator runs Opus, Build and review's Sonnet: two members. The shared Codex reviewer is one.
        Assert.Equal(["Orchestrator", "Builder", "Reviewer", "Designer", "Orchestrator (Sonnet)"], names);
        Assert.All(_teams.All().SelectMany(t => t.Members), m => Assert.NotNull(m.Member));
        Assert.Equal(3, _teams.All().Count(t => t.Members.Any(m => m.Member == Named("Reviewer").Id)));
    }

    [Fact]
    public void A_member_changed_once_is_changed_in_every_team_it_is_in_and_each_keeps_its_start()
    {
        var reviewer = Named("Reviewer");
        var full = _teams.Find(BuiltInTeams.FullId)!;
        _teams.Save(full with { Members = [.. full.Members.Select(m => m.Member == reviewer.Id ? m with { Starts = TeamStarts.PerTask } : m)] });

        _teams.SaveMember(reviewer with { Agent = TeamAgents.Claude, Model = "opus", Effort = "high" });

        var lines = _teams.All().SelectMany(t => t.Members.Select(m => (Team: t.Id, Line: m))).Where(x => x.Line.Member == reviewer.Id).ToList();
        Assert.Equal(3, lines.Count);
        Assert.All(lines, x => Assert.Equal((TeamAgents.Claude, "opus", "high"), (x.Line.Agent, x.Line.Model, x.Line.Effort)));
        Assert.Equal(TeamStarts.PerTask, lines.Single(x => x.Team == BuiltInTeams.FullId).Line.Starts);
        Assert.Equal(TeamStarts.PerCommit, lines.First(x => x.Team == BuiltInTeams.QuickFixId).Line.Starts);
    }

    [Fact]
    public void Deleting_a_member_takes_it_out_of_its_teams()
    {
        var designer = Named("Designer");

        _teams.DeleteMember(designer.Id);

        Assert.DoesNotContain(_teams.Members(), m => m.Id == designer.Id);
        Assert.DoesNotContain(_teams.All().SelectMany(t => t.Members), m => m.Member == designer.Id || m.Role == TeamRoles.Designer);
    }

    [Fact]
    public void A_new_member_gets_an_id_and_a_taken_name_is_refused()
    {
        _teams.SaveMember(new TeamMember("", " Core builder ", TeamRoles.Builder, TeamAgents.Codex, "", "", TeamStarts.PerTask));

        Assert.StartsWith("m", Named("Core builder").Id);
        var refused = Assert.Throws<SpecialistRefusedException>(() => _teams.SaveMember(new TeamMember("", "core BUILDER", TeamRoles.Reviewer, TeamAgents.Claude, "", "", TeamStarts.PerCommit)));
        Assert.Contains("already", refused.Message);
    }

    [Fact]
    public void A_specialist_is_named_as_its_member_and_needs_instructions()
    {
        var docs = new TeamMember("", "Docs writer", TeamRoles.Builder, TeamAgents.Claude, "", "", TeamStarts.PerTask, Specialist: new Specialist("old name"));

        Assert.Throws<SpecialistRefusedException>(() => _teams.SaveMember(docs));
        _teams.SaveMember(docs with { Instructions = "Short sentences." });

        Assert.Equal("Docs writer", Named("Docs writer").Specialist!.Name);
    }

    [Fact]
    public void A_team_has_one_member_of_each_of_our_roles()
    {
        _teams.SaveMember(new TeamMember("", "Second builder", TeamRoles.Builder, TeamAgents.Codex, "", "", TeamStarts.PerTask));
        var quick = _teams.Find(BuiltInTeams.QuickFixId)!;

        var refused = Assert.Throws<TeamRuleException>(() => _teams.Save(quick with { Members = [.. quick.Members, Named("Second builder").InTeam(TeamStarts.PerTask)] }));

        Assert.Contains("two Builders", refused.Message);
    }

    [Fact]
    public void Our_instructions_left_as_they_are_stay_ours_so_a_newer_default_reaches_the_member()
    {
        var builder = Named("Builder");

        _teams.SaveMember(builder with { Instructions = TeamDefaults.Ours.Latest(TeamRoles.Builder).Text });

        Assert.Null(Named("Builder").Instructions);
    }
}
