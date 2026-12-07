using System.IO;
using System.Text.Json;
using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Platform;
using Termilly.Desktop.Services;
using Termilly.Desktop.Teams;
using Termilly.Shared;

namespace Termilly.Desktop.Tests;

/// <summary>
/// A team saved or deleted in Settings › Teams: the page hears whether teams.json was written, so its note says the
/// team was saved only once it was, and why not when the write failed.
/// </summary>
public sealed class TeamSaveAnswerTests : IDisposable
{
    private const string RequestId = "team1";
    private readonly string _dir = Directory.CreateTempSubdirectory("termilly-team-save-").FullName;
    private readonly Sink _sink = new();
    private readonly MessageRouter _router = new(PageChannel.Json);

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    /// <summary>The handler over teams.json at <paramref name="path"/>; a run's parts aren't reached by saves and deletes.</summary>
    private void Start(string path)
    {
        var teams = new TeamDefinitionsFile(path, TeamDefaults.Ours);
        var engine = new TeamEngine(teams, new NoRuns(), null!, null!, null!, null!, TimeProvider.System, null!, null!, null!, TeamDefaults.Ours);
        new TeamsHandler(new PageChannel(_sink), engine, teams, TeamDefaults.Ours).Register(_router);
    }

    /// <summary>A teams.json that can't be written: its folder is a file.</summary>
    private string Unwritable()
    {
        var blocker = Path.Combine(_dir, "blocker");
        File.WriteAllText(blocker, "");
        return Path.Combine(blocker, TeamDefinitionsFile.FileName);
    }

    private void Page(object message) => _router.Dispatch(JsonSerializer.SerializeToElement(message, PageChannel.Json), null);

    private static object Team(string id) => new
    {
        id, name = "Docs", members = new[] { new { role = TeamRoles.Builder, agent = TeamAgents.Claude, model = "", starts = TeamStarts.PerTask } },
        asks = new { plan = true, land = true, goal = true }, buildersAtOnce = 1, costLimit = 0, sleepAfterMinutes = 0,
    };

    /// <summary>The page's answer to the request: its error, null when written.</summary>
    private string? Answer()
    {
        var done = _sink.Sent.Select(json => JsonElement.Parse(json))
            .Single(m => m.GetProperty(HostMessage.TypeProperty).GetString() == ToPage.TeamDone.Type);
        Assert.Equal(RequestId, done.GetProperty("requestId").GetString());
        var error = done.GetProperty("error");
        return error.ValueKind == JsonValueKind.Null ? null : error.GetString();
    }

    [Fact]
    public void A_saved_team_is_answered_once_written()
    {
        var path = Path.Combine(_dir, TeamDefinitionsFile.FileName);
        Start(path);

        Page(new { type = FromPage.TeamSave.Type, requestId = RequestId, team = Team("t-docs") });

        Assert.Null(Answer());
        Assert.Contains("t-docs", File.ReadAllText(path));
    }

    [Fact]
    public void The_pages_teams_come_with_each_roles_texts_and_default_instructions_are_saved_as_ours()
    {
        var path = Path.Combine(_dir, TeamDefinitionsFile.FileName);
        Start(path);
        var ours = TeamDefaults.Ours.Latest(TeamRoles.Builder).Text;
        var team = new TeamDefinition("t-docs", "Docs", [new(TeamRoles.Builder, TeamAgents.Claude, "", TeamStarts.PerTask, ours, 1)], new TeamAsks(), 1, 0, 0);

        Page(new { type = FromPage.TeamSave.Type, requestId = RequestId, team });

        Assert.DoesNotContain(ours, File.ReadAllText(path));
        var state = _sink.Sent.Select(json => JsonElement.Parse(json))
            .Single(m => m.GetProperty(HostMessage.TypeProperty).GetString() == ToPage.TeamsState.Type);
        var builder = state.GetProperty("roles").EnumerateArray().Single(r => r.GetProperty("role").GetString() == TeamRoles.Builder);
        Assert.Equal(ours, builder.GetProperty("current").GetProperty("text").GetString());
        Assert.Equal(1, builder.GetProperty("current").GetProperty("version").GetInt32());
        Assert.Equal(0, builder.GetProperty("earlier").GetArrayLength());
        Assert.Equal(TeamBriefs.TermillyPart(TeamRoles.Builder), builder.GetProperty("termilly").GetString());
    }

    [Fact]
    public void A_save_that_fails_to_write_is_answered_with_why()
    {
        Start(Unwritable());

        Page(new { type = FromPage.TeamSave.Type, requestId = RequestId, team = Team("t-docs") });

        Assert.False(string.IsNullOrEmpty(Answer()));
    }

    [Fact]
    public void A_deleted_team_is_answered_once_written()
    {
        var path = Path.Combine(_dir, TeamDefinitionsFile.FileName);
        Start(path);
        Page(new { type = FromPage.TeamSave.Type, requestId = "first", team = Team("t-docs") });
        _sink.Sent.Clear();

        Page(new { type = FromPage.TeamDelete.Type, requestId = RequestId, id = "t-docs" });

        Assert.Null(Answer());
        Assert.DoesNotContain("t-docs", File.ReadAllText(path));
    }

    [Fact]
    public void A_delete_that_fails_to_write_is_answered_with_why()
    {
        Start(Unwritable());

        Page(new { type = FromPage.TeamDelete.Type, requestId = RequestId, id = BuiltInTeams.QuickFixId });

        Assert.False(string.IsNullOrEmpty(Answer()));
    }

    [Fact]
    public void A_save_with_no_team_is_answered_as_not_written()
    {
        Start(Path.Combine(_dir, TeamDefinitionsFile.FileName));

        Page(new { type = FromPage.TeamSave.Type, requestId = RequestId });

        Assert.False(string.IsNullOrEmpty(Answer()));
    }

    private sealed class Sink : IPageSink
    {
        public List<string> Sent { get; } = [];
        public void Send(string json) => Sent.Add(json);
    }

    private sealed class NoRuns : ITeamRuns
    {
        public IReadOnlyList<TeamRun> All() => [];
        public TeamRun? Find(string id) => null;
        public void Save(TeamRun run) { }
        public void Remove(string id) { }
    }
}
