using System.IO;
using System.Text.Json;
using Termilly.Desktop.Security;

namespace Termilly.Desktop.Teams;

/// <summary>The teams you made, and the built-in ones until you change them.</summary>
internal interface ITeamDefinitions
{
    IReadOnlyList<TeamDefinition> All();
    TeamDefinition? Find(string id);
    /// <summary>Adds a team, or replaces the one with its id.</summary>
    void Save(TeamDefinition team);
    void Delete(string id);
}

/// <summary>Team runs, saved after every change so a restart carries on where it was.</summary>
internal interface ITeamRuns
{
    IReadOnlyList<TeamRun> All();
    TeamRun? Find(string id);
    void Save(TeamRun run);
    void Remove(string id);
}

/// <summary>The built-in teams: Full team, Build and review, Quick fix. Claude builds and Codex reviews, as in Coral's and Herdr's pairings.</summary>
internal static class BuiltInTeams
{
    public const string FullId = "full";
    public const string BuildReviewId = "build-review";
    public const string QuickFixId = "quick-fix";

    private const string Opus = "opus";
    private const string Sonnet = "sonnet";
    /// <summary>Codex's own default model (its config), as a plain codex run uses.</summary>
    private const string CodexModel = "";
    private const int Builders = 2;
    private const decimal FullLimit = 15;
    private const decimal SmallLimit = 10;
    private const int SleepMinutes = 60;

    private static readonly TeamMemberSpec Reviewer = new(TeamRoles.Reviewer, TeamAgents.Codex, CodexModel, TeamStarts.PerCommit);

    public static readonly IReadOnlyList<TeamDefinition> All =
    [
        new(FullId, "Full team",
            [new(TeamRoles.Orchestrator, TeamAgents.Claude, Opus, TeamStarts.EveryRun), new(TeamRoles.Builder, TeamAgents.Claude, Sonnet, TeamStarts.PerTask),
             Reviewer, new(TeamRoles.Designer, TeamAgents.Claude, Opus, TeamStarts.DesignTasks)],
            new TeamAsks(), Builders, FullLimit, SleepMinutes, BuiltIn: true),
        new(BuildReviewId, "Build and review",
            [new(TeamRoles.Orchestrator, TeamAgents.Claude, Sonnet, TeamStarts.EveryRun), new(TeamRoles.Builder, TeamAgents.Claude, Sonnet, TeamStarts.PerTask), Reviewer],
            new TeamAsks(), Builders, SmallLimit, SleepMinutes, BuiltIn: true),
        new(QuickFixId, "Quick fix",
            [new(TeamRoles.Builder, TeamAgents.Claude, Sonnet, TeamStarts.PerTask), Reviewer],
            new TeamAsks(Plan: false), 1, SmallLimit, SleepMinutes, BuiltIn: true),
    ];
}

/// <summary>teams.json in the data folder: what you changed; a built-in one you haven't changed comes from code.</summary>
internal sealed class TeamDefinitionsFile(string path, TeamDefaults defaults) : ITeamDefinitions
{
    public const string FileName = "teams.json";
    private readonly Lock _lock = new();

    private sealed record Saved(List<TeamDefinition> Teams, List<string> Deleted);

    public IReadOnlyList<TeamDefinition> All()
    {
        lock (_lock)
        {
            var saved = Read();
            var own = saved.Teams.ToDictionary(t => t.Id);
            var builtIn = BuiltInTeams.All.Where(t => !saved.Deleted.Contains(t.Id)).Select(t => own.Remove(t.Id, out var mine) ? mine : t);
            return [.. builtIn, .. own.Values];
        }
    }

    public TeamDefinition? Find(string id) => All().FirstOrDefault(t => t.Id == id);

    public void Save(TeamDefinition team)
    {
        lock (_lock)
        {
            var saved = Read();
            saved.Teams.RemoveAll(t => t.Id == team.Id);
            saved.Teams.Add(defaults.AsSaved(Specialists.Checked(team)));
            saved.Deleted.Remove(team.Id);
            Write(saved);
        }
    }

    public void Delete(string id)
    {
        lock (_lock)
        {
            var saved = Read();
            saved.Teams.RemoveAll(t => t.Id == id);
            if (BuiltInTeams.All.Any(t => t.Id == id) && !saved.Deleted.Contains(id))
            {
                saved.Deleted.Add(id);
            }
            Write(saved);
        }
    }

    private Saved Read()
    {
        try
        {
            return File.Exists(path) ? JsonSerializer.Deserialize<Saved>(File.ReadAllText(path), TeamJson.Options) ?? Empty() : Empty();
        }
        catch (JsonException)
        {
            return Empty(); // a damaged file: the built-in teams, and yours made again
        }
    }

    private static Saved Empty() => new([], []);

    private void Write(Saved saved) => AppPaths.WriteAtomically(path, JsonSerializer.Serialize(saved, TeamJson.Options));
}

/// <summary>team-runs.tmw, sealed like the workspaces: a run's goal and messages can say what you're working on.</summary>
internal sealed class TeamRunsFile(Vault vault) : ITeamRuns
{
    public const string FileName = "team-runs.tmw";
    private readonly Lock _lock = new();
    private List<TeamRun>? _runs;

    private string Path => vault.PathOf(FileName);

    public IReadOnlyList<TeamRun> All()
    {
        lock (_lock)
        {
            return [.. Runs()];
        }
    }

    public TeamRun? Find(string id)
    {
        lock (_lock)
        {
            return Runs().FirstOrDefault(r => r.Id == id);
        }
    }

    public void Save(TeamRun run)
    {
        lock (_lock)
        {
            var runs = Runs();
            var at = runs.FindIndex(r => r.Id == run.Id);
            if (at < 0)
            {
                runs.Add(run);
            }
            else
            {
                runs[at] = run;
            }
            vault.WriteSealed(Path, JsonSerializer.Serialize(runs, TeamJson.Options));
        }
    }

    public void Remove(string id)
    {
        lock (_lock)
        {
            // Written before it's forgotten here: a write that fails leaves the run as it was.
            var left = Runs().Where(r => r.Id != id).ToList();
            if (left.Count < Runs().Count)
            {
                vault.WriteSealed(Path, JsonSerializer.Serialize(left, TeamJson.Options));
                _runs = left;
            }
        }
    }

    private List<TeamRun> Runs()
    {
        if (_runs is null)
        {
            using var doc = vault.ReadJson(Path);
            _runs = doc?.Deserialize<List<TeamRun>>(TeamJson.Options) ?? [];
        }
        return _runs;
    }
}

/// <summary>How teams and runs are written: camelCase, as the page reads them.</summary>
internal static class TeamJson
{
    public static readonly JsonSerializerOptions Options = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };
}
