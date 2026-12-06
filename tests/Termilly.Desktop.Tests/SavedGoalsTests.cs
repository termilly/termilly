using System.IO;
using System.Text.Json;
using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Platform;
using Termilly.Desktop.Services;
using Termilly.Desktop.Teams;
using Termilly.Shared;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>Saved goals (saved-goals.json next to teams.json) and the page messages that list, save, rename and delete them.</summary>
public sealed class SavedGoalsTests : IDisposable
{
    private const string RequestId = "sg1";
    private readonly string _dir = Directory.CreateTempSubdirectory("termilly-saved-goals-").FullName;
    private readonly Sink _sink = new();
    private readonly MessageRouter _router = new(PageChannel.Json);

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private string FilePath => Path.Combine(_dir, SavedGoalsFile.FileName);

    private SavedGoalsFile Store() => new(FilePath);

    private static SavedGoal Goal(string id, string name) =>
        new(id, name, "Add dark mode", ["docs/plan.md"], ["task1"], ["termilly/termilly#12"], "full", "D:/code", "develop", "npm test");

    private void Start(ISavedGoals goals) => new SavedGoalsHandler(new PageChannel(_sink), goals).Register(_router);

    private void Page(object message) => _router.Dispatch(JsonSerializer.SerializeToElement(message, PageChannel.Json), null);

    private JsonElement[] Sent(string type) =>
        [.. _sink.Sent.Select(json => JsonElement.Parse(json)).Where(m => m.GetProperty(HostMessage.TypeProperty).GetString() == type)];

    [Fact]
    public void The_file_sits_next_to_teams_json()
    {
        Assert.Equal("saved-goals.json", SavedGoalsFile.FileName);
    }

    [Fact]
    public void A_missing_file_is_an_empty_list()
    {
        Assert.Empty(Store().All());
    }

    [Fact]
    public void A_saved_goal_comes_back_whole()
    {
        Store().Save(Goal("g1", "Dark mode"));

        var back = Assert.Single(Store().All());
        Assert.Equal(Goal("g1", "Dark mode").Name, back.Name);
        Assert.Equal(["docs/plan.md"], back.Files);
        Assert.Equal(["task1"], back.Tasks);
        Assert.Equal(["termilly/termilly#12"], back.Issues);
        Assert.Equal(("full", "D:/code", "develop", "npm test"), (back.TeamId, back.Folder, back.Branch, back.Check));
    }

    [Fact]
    public void Saving_an_id_again_replaces_it_in_place()
    {
        var store = Store();
        store.Save(Goal("g1", "One"));
        store.Save(Goal("g2", "Two"));
        store.Save(Goal("g1", "One again"));

        Assert.Equal(["One again", "Two"], Store().All().Select(g => g.Name));
    }

    [Fact]
    public void A_partial_file_with_unknown_fields_is_read()
    {
        File.WriteAllText(FilePath, """[{"id":"g1","name":"Old","goal":"x","later":42}]""");

        var goal = Assert.Single(Store().All());
        Assert.Equal("Old", goal.Name);
        Assert.Empty(goal.Files);
        Assert.Equal("", goal.Branch);
    }

    [Fact]
    public void A_damaged_file_is_an_empty_list()
    {
        File.WriteAllText(FilePath, "{ not json");
        Assert.Empty(Store().All());
    }

    [Fact]
    public void A_goal_is_renamed_and_deleted_and_the_rest_stay()
    {
        var store = Store();
        store.Save(Goal("g1", "One"));
        store.Save(Goal("g2", "Two"));

        store.Rename("g2", "Second");
        store.Delete("g1");

        var left = Assert.Single(Store().All());
        Assert.Equal(("g2", "Second"), (left.Id, left.Name));
    }

    [Fact]
    public void Renaming_or_deleting_an_unknown_goal_changes_nothing()
    {
        var store = Store();
        store.Save(Goal("g1", "One"));
        store.Rename("nope", "X");
        store.Delete("nope");
        Assert.Equal(["One"], Store().All().Select(g => g.Name));
    }

    [Fact]
    public void The_page_asks_and_gets_the_list()
    {
        Store().Save(Goal("g1", "One"));
        Start(Store());

        Page(new { type = FromPage.SavedGoalsLoad.Type });

        var names = Sent(ToPage.SavedGoalsState.Type).Single().GetProperty("goals").EnumerateArray().Select(g => g.GetProperty("name").GetString());
        Assert.Equal(["One"], names);
    }

    [Fact]
    public void A_save_from_the_page_is_written_and_the_list_is_pushed()
    {
        Start(Store());

        Page(new { type = FromPage.SavedGoalSave.Type, requestId = RequestId, goal = Goal("g1", "One") });

        Assert.Equal(["One"], Store().All().Select(g => g.Name));
        Assert.Equal(1, Sent(ToPage.SavedGoalsState.Type).Single().GetProperty("goals").GetArrayLength());
        Assert.Equal(JsonValueKind.Null, Sent(ToPage.TeamDone.Type).Single().GetProperty("error").ValueKind);
    }

    [Fact]
    public void Rename_and_delete_from_the_page_are_written()
    {
        var store = Store();
        store.Save(Goal("g1", "One"));
        store.Save(Goal("g2", "Two"));
        Start(Store());

        Page(new { type = FromPage.SavedGoalRename.Type, requestId = RequestId, id = "g1", name = "First" });
        Page(new { type = FromPage.SavedGoalDelete.Type, requestId = RequestId, id = "g2" });

        Assert.Equal(["First"], Store().All().Select(g => g.Name));
    }

    [Fact]
    public void A_write_that_fails_is_answered_with_why()
    {
        var blocker = Path.Combine(_dir, "blocker");
        File.WriteAllText(blocker, "");
        Start(new SavedGoalsFile(Path.Combine(blocker, SavedGoalsFile.FileName)));

        Page(new { type = FromPage.SavedGoalSave.Type, requestId = RequestId, goal = Goal("g1", "One") });

        Assert.False(string.IsNullOrEmpty(Sent(ToPage.TeamDone.Type).Single().GetProperty("error").GetString()));
    }

    [Fact]
    public void A_store_that_cannot_be_read_still_answers_every_request()
    {
        Start(new Unreadable());

        Page(new { type = FromPage.SavedGoalSave.Type, requestId = "a", goal = Goal("g1", "One") });
        Page(new { type = FromPage.SavedGoalRename.Type, requestId = "b", id = "g1", name = "X" });
        Page(new { type = FromPage.SavedGoalDelete.Type, requestId = "c", id = "g1" });

        var done = Sent(ToPage.TeamDone.Type);
        Assert.Equal(["a", "b", "c"], done.Select(d => d.GetProperty("requestId").GetString()));
        Assert.All(done, d => Assert.False(string.IsNullOrEmpty(d.GetProperty("error").GetString())));
    }

    [Fact]
    public void Null_entries_in_the_file_are_skipped()
    {
        File.WriteAllText(FilePath, """[null,{"id":"g1","name":"One"},null]""");

        Assert.Equal(["One"], Store().All().Select(g => g.Name));
        Store().Save(Goal("g2", "Two"));
        Assert.Equal(["One", "Two"], Store().All().Select(g => g.Name));
    }

    private sealed class Unreadable : ISavedGoals
    {
        public IReadOnlyList<SavedGoal> All() => throw new IOException("Can't read saved goals.");
        public void Save(SavedGoal goal) { }
        public void Rename(string id, string name) { }
        public void Delete(string id) { }
    }

    private sealed class Sink : IPageSink
    {
        public List<string> Sent { get; } = [];
        public void Send(string json) => Sent.Add(json);
    }
}
