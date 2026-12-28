using System.IO;
using System.Text.Json.Nodes;
using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Phone;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Tests;

/// <summary>The Chat view of a terminal another Termilly computer shows (Phone/PcChats.cs).</summary>
public sealed class PcChatTests
{
    private const string Pane = "t1";
    private const string Session = "s1";
    private const string Agent = "claude";

    private sealed class Settings : ISettingsStore
    {
        public AppSettings Current { get; } = new() { Phone = new PhoneSettings { SharePrompts = false } };
#pragma warning disable CS0067 // never raised here
        public event Action<SettingsSaved>? Saved;
#pragma warning restore CS0067
        public void Save(AppSettings settings) => throw new NotSupportedException();
    }

    /// <summary>Repeats when the test says.</summary>
    private sealed class ByHand(Action work) : IRepeating
    {
        public void Start(TimeSpan every)
        {
        }

        public void Stop()
        {
        }

        public void Dispose()
        {
        }

        public void Tick() => work();
    }

    [Fact]
    public async Task Nothing_is_followed_while_prompt_history_is_off_for_other_computers()
    {
        var chats = new PcChats(null!, new Settings(), null!, null!, null!);
        Assert.Null(await chats.OpenAsync(Pane, Session, Agent, _ => throw new InvalidOperationException("Sent.")));
    }

    [Fact]
    public void Nothing_is_read_while_lines_are_on_their_way_then_all_that_changed_goes_at_once()
    {
        var path = Path.GetTempFileName();
        try
        {
            File.WriteAllText(path, Prompt("u1", "one"));
            var sent = new List<ToPage.CompactLines>();
            var taken = new TaskCompletionSource();
            ByHand? repeat = null;
            using var feed = PcChats.Follow(Pane, Session, Agent, lines =>
            {
                sent.Add(lines);
                return taken.Task;
            }, (_, _) => new CompactFileSource(_ => path, () => new CompactClaude()), work => repeat = new ByHand(work));

            repeat!.Tick();
            File.AppendAllText(path, Prompt("u2", "two"));
            repeat.Tick();
            File.AppendAllText(path, Prompt("u3", "three"));
            repeat.Tick();
            Assert.Single(sent);

            taken.SetResult();
            repeat.Tick();
            Assert.Equal([(true, "one"), (false, "two|three")], sent.Select(m => (m.Reset, string.Join("|", m.Lines.Select(l => l.Text)))));
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Fact]
    public void Only_full_updates_include_the_finished_part_of_the_previous_chat()
    {
        var talk = new PcChats.EarlierTalk(Agent, Session, 10);
        var line = new CompactLine("k", CompactKinds.Tool, "build", Done: false, At: 10);
        var earlier = PcChats.EarlierLines(talk, [line with { At = null }, line with { At = 9 }, line]).ToList();
        var update = new ToPage.CompactLines(Pane, "next", [line], true);
        var all = PcChats.WithEarlier(update, earlier);
        Assert.Equal([line with { Key = "earlier:s1:k", Done = true }, line], all.Lines);
        Assert.Single(PcChats.WithEarlier(update with { Reset = false }, earlier).Lines);
    }

    [Fact]
    public void Lines_read_there_as_they_were_sent()
    {
        var line = new CompactLine("k1", CompactKinds.Tool, "npm test", CompactVerbs.Test, "23 passed");
        var message = JsonNode.Parse(PcChat.Message(new ToPage.CompactLines(Pane, Session, [line], true)).ToJsonString())!.AsObject();
        var read = PcChat.Read("here", message)!;
        Assert.Equal(("here", Session, true), (read.Id, read.Session, read.Reset));
        Assert.Equal((line.Key, line.Kind, line.Text, line.Verb, line.Detail), (read.Lines[0].Key, read.Lines[0].Kind, read.Lines[0].Text, read.Lines[0].Verb, read.Lines[0].Detail));
    }

    [Theory]
    [InlineData("""{"type":"chat","pane":"t1"}""")]
    [InlineData("""{"type":"chat","session":"s1","lines":"none"}""")]
    public void Lines_that_dont_read_are_left_out(string message) =>
        Assert.Null(PcChat.Read("here", JsonNode.Parse(message)!.AsObject()));

    private static string Prompt(string uuid, string text) =>
        $$$"""{"type":"user","uuid":"{{{uuid}}}","cwd":"/w","message":{"role":"user","content":"{{{text}}}"}}""" + "\n";
}
