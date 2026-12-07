using System.IO;
using Termilly.Desktop.Security;
using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>Teams (teams.json, with the built-in ones) and runs (team-runs.tmw).</summary>
public sealed class TeamStoresTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-teams-" + Guid.NewGuid().ToString("N"));

    public TeamStoresTests() => Directory.CreateDirectory(_dir);

    public void Dispose() => Directory.Delete(_dir, true);

    private TeamDefinitionsFile Teams() => new(Path.Combine(_dir, TeamDefinitionsFile.FileName), TeamDefaults.Ours);

    [Fact]
    public void The_built_in_teams_are_there_before_anything_is_saved()
    {
        var names = Teams().All().Select(t => t.Name);
        Assert.Equal(["Full team", "Build and review", "Quick fix"], names);
        var full = Teams().Find(BuiltInTeams.FullId)!;
        Assert.Equal([TeamRoles.Orchestrator, TeamRoles.Builder, TeamRoles.Reviewer, TeamRoles.Designer], full.Members.Select(m => m.Role));
        Assert.Equal(TeamAgents.Codex, full.Members.Single(m => m.Role == TeamRoles.Reviewer).Agent);
    }

    [Fact]
    public void A_changed_built_in_team_keeps_its_place_and_a_new_one_comes_after()
    {
        var teams = Teams();
        var full = teams.Find(BuiltInTeams.FullId)! with { BuildersAtOnce = 3 };
        teams.Save(full);
        teams.Save(new TeamDefinition("mine", "Docs team", [], new TeamAsks(), 1, 0, 0));

        var again = Teams().All();
        Assert.Equal(["Full team", "Build and review", "Quick fix", "Docs team"], again.Select(t => t.Name));
        Assert.Equal(3, again[0].BuildersAtOnce);
    }

    [Fact]
    public void A_deleted_built_in_team_stays_deleted()
    {
        var teams = Teams();
        teams.Delete(BuiltInTeams.QuickFixId);
        Assert.DoesNotContain(Teams().All(), t => t.Id == BuiltInTeams.QuickFixId);
    }

    [Fact]
    public void Runs_are_saved_sealed_and_read_back()
    {
        var vault = Vault.Open(_dir);
        var runs = new TeamRunsFile(vault);
        var run = new TeamRun { Id = "r1", Goal = "Notepad export", Team = BuiltInTeams.All[0], Tasks = [new RunTask { Number = 1, Title = "One" }] };
        runs.Save(run);
        run.State = RunStates.Running;
        runs.Save(run);

        var again = new TeamRunsFile(Vault.Open(_dir)).All();
        Assert.Single(again);
        Assert.Equal(RunStates.Running, again[0].State);
        Assert.Equal("One", again[0].Tasks[0].Title);
        Assert.DoesNotContain("Notepad export", File.ReadAllText(Path.Combine(_dir, TeamRunsFile.FileName)));
    }
}
