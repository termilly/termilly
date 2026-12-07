using System.IO;
using System.Text.Json;
using Termilly.Desktop.Security;
using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>
/// teams.json and a run as Termilly writes them today, kept as text: a later version loads every value as it was (it
/// may add its own). Each is one line, as written, so line endings can't differ between systems.
/// </summary>
public sealed class TeamSavedDataTests : IDisposable
{
    private const string TeamsJson =
        """{"teams":[{"id":"full","name":"Full team","members":[{"role":"orchestrator","agent":"claude","model":"sonnet","starts":"run"},{"role":"builder","agent":"codex","model":"","starts":"task"},{"role":"reviewer","agent":"claude","model":"opus","starts":"commit"}],"asks":{"plan":false,"land":true,"goal":false},"buildersAtOnce":3,"costLimit":22.5,"sleepAfterMinutes":0,"builtIn":true},{"id":"mine","name":"Docs team","members":[{"role":"builder","agent":"claude","model":"sonnet","starts":"task"}],"asks":{"plan":true,"land":false,"goal":true},"buildersAtOnce":1,"costLimit":0,"sleepAfterMinutes":15,"builtIn":false}],"deleted":["quick-fix"]}""";

    private const string RunsJson =
        """[{"id":"r1","teamId":"mine","team":{"id":"mine","name":"Docs team","members":[{"role":"orchestrator","agent":"claude","model":"opus","starts":"run"},{"role":"builder","agent":"codex","model":"","starts":"task"}],"asks":{"plan":true,"land":false,"goal":true},"buildersAtOnce":2,"costLimit":10,"sleepAfterMinutes":60,"builtIn":false},"goal":"Export pages","goalLine":"Pages export","asked":"Export them","files":["docs/export.md"],"title":"Export","name":"Export pages","folder":"D:/repo","baseBranch":"main","teamBranch":"team/export","landingFolder":"D:/repo.worktrees/team-export","check":"npm run check","state":"closed","showTerminals":true,"todo":{"task":"todo1","owner":"w1"},"alsoTodo":["todo2"],"workspace":"w1","tasks":[{"number":1,"title":"Export one page","details":"A writer","doneWhen":"A test passes","files":["js/export.js"],"role":"builder","after":[],"state":"review","member":"b1","folder":"D:/repo.worktrees/team-export-1","branch":"team/export-1","commit":"3f9c2d1","summary":"writer","findings":"No test","answers":["Which encoding? UTF-8"],"rounds":2,"reviewRounds":1,"builtBy":"Builder 1","work":{"from":"base1","commits":2,"total":{"files":1,"added":5,"removed":1},"files":[{"path":"a.js","added":5,"removed":1}]},"reminded":true,"reviewing":true,"changes":{"files":1,"added":5,"removed":1},"undoneMerges":["m0"],"acceptedByItself":true,"notByItself":"The check failed","merge":{"before":"base1","commit":"m1"}},{"number":2,"title":"Menu item","details":"","doneWhen":"","files":[],"role":"designer","after":[1],"state":"planned","member":null,"folder":null,"branch":null,"commit":null,"summary":null,"findings":null,"answers":[],"rounds":0,"reviewRounds":0,"builtBy":null,"work":null,"reminded":false,"reviewing":false,"changes":null,"undoneMerges":[],"acceptedByItself":false,"notByItself":null,"merge":null}],"members":[{"id":"b1","role":"builder","agent":"codex","model":"","name":"Builder 1","pane":"p-b1","session":"s-b1","task":1,"state":"waiting","doing":"Writing","quietSince":"2026-11-29T10:00:00+00:00","shown":true,"cost":1.25,"reminders":1,"waitsOnBackground":true,"backgroundEnded":"2026-11-29T10:05:00+00:00"}],"inbox":[{"id":"i1","kind":"question","task":1,"from":"b1","text":"Which encoding?","choices":["UTF-8","UTF-16"],"recommended":"UTF-8","at":"2026-11-29T10:00:00+00:00","forYou":false,"answer":"UTF-8"}],"messages":[{"from":"b1","to":"you","kind":"report","text":"#1 done","at":"2026-11-29T10:00:00+00:00","task":1}],"pending":[{"member":"b1","text":"Carry on"}],"planNote":"One writer.","planShort":"A writer.","planLeftOut":["Pictures"],"planQuestions":[{"question":"Remember the folder?","choices":["Yes","No"],"recommended":"Yes","answer":"No"}],"autoAccept":true,"accepted":[1],"cost":1.25,"started":"2026-11-29T09:00:00+00:00","closedFrom":"running","checkedAt":"2026-11-29T10:10:00+00:00","summary":{"met":true,"text":"Done","tasks":[{"number":1,"says":"Exports a page"}],"noticed":["Slow"],"total":{"files":1,"added":5,"removed":1},"merge":{"ok":false,"why":"Conflicts","files":["a.js"]},"at":"2026-11-29T11:00:00+00:00"},"finish":{"choice":{"changes":"merge","removeWorktrees":true,"tickTodo":true,"saveSummary":false,"deleteBranches":true},"steps":[{"kind":"merge","state":"done","text":"Merge","detail":"m2"}],"ended":true,"mergedFrom":"base1","mergeCommit":"m2","undone":true,"pullRequest":7,"pullRequestUrl":"https://example.com/7","savedAs":"docs/summary.md","deletedTeamTip":"tip1","leftoversGone":true},"resolve":{"before":"base1","commit":"m3","checking":true,"checkFailed":"1 test failed"}}]""";

    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-teams-" + Guid.NewGuid().ToString("N"));

    public TeamSavedDataTests() => Directory.CreateDirectory(_dir);

    public void Dispose() => Directory.Delete(_dir, true);

    /// <summary>Everything saved is there with its value; what the loaded one has besides isn't looked at.</summary>
    private static void Kept(JsonElement saved, JsonElement loaded, string at)
    {
        Assert.True(saved.ValueKind == loaded.ValueKind, $"{at}: {saved} became {loaded}");
        switch (saved.ValueKind)
        {
            case JsonValueKind.Object:
                foreach (var property in saved.EnumerateObject())
                {
                    Assert.True(loaded.TryGetProperty(property.Name, out var value), $"{at}.{property.Name} is gone");
                    Kept(property.Value, value, $"{at}.{property.Name}");
                }
                break;
            case JsonValueKind.Array:
                Assert.True(saved.GetArrayLength() == loaded.GetArrayLength(), $"{at}: {saved} became {loaded}");
                for (var i = 0; i < saved.GetArrayLength(); i++)
                {
                    Kept(saved[i], loaded[i], $"{at}[{i}]");
                }
                break;
            default:
                Assert.True(saved.ToString() == loaded.ToString(), $"{at}: {saved} became {loaded}");
                break;
        }
    }

    private static JsonElement Json<T>(T value) => JsonSerializer.SerializeToElement(value, TeamJson.Options);

    [Fact]
    public void Todays_teams_json_loads_as_it_was()
    {
        var path = Path.Combine(_dir, TeamDefinitionsFile.FileName);
        File.WriteAllText(path, TeamsJson);

        var teams = new TeamDefinitionsFile(path, TeamDefaults.Ours).All();

        // The changed built-in team in its place, the untouched one from code, the deleted one gone, then your own.
        Assert.Equal([BuiltInTeams.FullId, BuiltInTeams.BuildReviewId, "mine"], teams.Select(t => t.Id));
        Assert.Same(BuiltInTeams.All[1], teams[1]);
        using var saved = JsonDocument.Parse(TeamsJson);
        Kept(saved.RootElement.GetProperty("teams"), Json(new[] { teams[0], teams[2] }), "teams");
    }

    [Fact]
    public void Todays_saved_run_loads_as_it_was()
    {
        var vault = Vault.Open(_dir);
        vault.WriteSealed(vault.PathOf(TeamRunsFile.FileName), RunsJson);

        var runs = new TeamRunsFile(Vault.Open(_dir)).All();

        using var saved = JsonDocument.Parse(RunsJson);
        Kept(saved.RootElement, Json(runs), "runs");
    }
}
