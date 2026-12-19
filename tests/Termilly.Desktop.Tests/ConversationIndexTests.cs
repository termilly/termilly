using System.IO;
using Termilly.Desktop.Conversations;
using Termilly.Desktop.Security;
using Termilly.Shared;

namespace Termilly.Desktop.Tests;

/// <summary>Searching past conversations, and the index that reads only what changed and keeps a sealed cache.</summary>
public sealed class ConversationIndexTests : IDisposable
{
    private const long Day = 24 * 60 * 60 * 1000L;
    private static readonly long Now = DateTimeOffset.Parse("2026-12-14T12:00:00Z", System.Globalization.CultureInfo.InvariantCulture).ToUnixTimeMilliseconds();
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-index-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(_dir))
        {
            Directory.Delete(_dir, recursive: true);
        }
    }

    private static Conversation C(string session, string? title, string folder, long lastAt, bool background = false,
        string agent = AgentKinds.Claude, string branch = "main", params (string Who, string Text)[] turns) =>
        new(new ConversationInfo(agent, session, title, folder, branch, null, lastAt, lastAt, background, turns.Count(t => t.Who == Speaker.You)),
            turns.Select(t => new ConversationTurn(t.Who, t.Text, lastAt)).ToArray());

    private static readonly Conversation[] All =
    [
        C("a", "Fix the login page", @"D:\work", Now - Day, turns: [(Speaker.You, "the button is off"), (Speaker.Agent, "moved it")]),
        C("b", "Tidy", @"D:\other", Now - 2 * Day, turns: [(Speaker.You, "rename login to sign in"), (Speaker.Agent, "done")]),
        C("c", "Review", @"D:\work", Now, background: true, agent: AgentKinds.Codex, turns: [(Speaker.You, "review"), (Speaker.Agent, "login looks fine")]),
        C("d", "Old", @"D:\work.worktrees\x", Now - 40 * Day, agent: AgentKinds.Codex, branch: "feature/old", turns: [(Speaker.You, "x"), (Speaker.Agent, "the login form")]),
    ];

    private static string[] Sessions(ConversationQuery q) =>
        ConversationSearch.Search(All, q, Now).Hits.Select(h => h.Info.Session).ToArray();

    [Fact]
    public void A_title_match_beats_a_prompt_which_beats_a_reply_and_background_sessions_are_left_out()
    {
        Assert.Equal(["a", "b", "d"], Sessions(new ConversationQuery("login")));
        Assert.Equal(["a", "b", "c", "d"], Sessions(new ConversationQuery("login", Background: true)));
        Assert.Equal(["a", "b", "d"], Sessions(new ConversationQuery(""))); // newest first
    }

    [Fact]
    public void Filters_narrow_it_down()
    {
        Assert.Equal(["d"], Sessions(new ConversationQuery("login", Agent: "codex")));
        Assert.Equal(["a", "d"], Sessions(new ConversationQuery("login", In: "D:/work")));
        Assert.Equal(["d"], Sessions(new ConversationQuery("", Branch: "old")));
        Assert.Equal(["a", "b"], Sessions(new ConversationQuery("login", SinceDays: 7)));
        Assert.Equal(["b"], Sessions(new ConversationQuery("login", Who: Speaker.You)));
        Assert.Equal(["d"], Sessions(new ConversationQuery("login", Who: Speaker.Agent)));
        Assert.Empty(Sessions(new ConversationQuery("login nowhere")));
    }

    [Fact]
    public void Conversations_in_the_folder_the_user_is_in_come_first_among_equals()
    {
        Assert.Equal(["b", "a"], Sessions(new ConversationQuery("", Here: @"D:\other")).Take(2));
    }

    [Fact]
    public void A_hit_shows_the_turns_with_the_words_cut_around_them()
    {
        var hit = ConversationSearch.Search(All, new ConversationQuery("login"), Now).Hits.Single(h => h.Info.Session == "b");
        var snippet = Assert.Single(hit.Snippets);
        Assert.Equal((Speaker.You, "rename login to sign in", 0), (snippet.Who, snippet.Text, snippet.Turn));

        var longText = new string('a', 500) + " needle " + new string('b', 500);
        var cut = ConversationSearch.Excerpt(longText, ["needle"]);
        Assert.StartsWith(ConversationSearch.Cut, cut);
        Assert.EndsWith(ConversationSearch.Cut, cut);
        Assert.Contains("needle", cut);
    }

    [Fact]
    public void Closed_agents_conversations_come_with_their_last_prompt_and_where_the_words_are()
    {
        Conversation[] all =
        [
            .. All,
            C("long", "Long", @"D:\work", Now, background: true, turns: [(Speaker.You, "first"), (Speaker.Agent, "the needle"), (Speaker.You, "and\n then"), (Speaker.Agent, "ok")]),
        ];
        ConversationKey[] keys = [new(AgentKinds.Claude, "long"), new(AgentKinds.Claude, "a"), new(AgentKinds.Claude, "c"), new(AgentKinds.Claude, "gone")];

        var found = ConversationSearch.Closed(all, keys, "NEEDLE");

        // Termilly's own are there too (a worker's terminal closes like any other); another agent's session isn't.
        Assert.Equal(["a", "long"], found.Select(f => f.Info.Session).Order());
        var hit = found.Single(f => f.Info.Session == "long");
        Assert.Equal(("and then", 4, true), (hit.LastPrompt, hit.Turns, hit.Found));
        Assert.Equal(1, Assert.Single(hit.Snippets).Turn);
        var other = found.Single(f => f.Info.Session == "a");
        Assert.False(other.Found);
        Assert.Empty(other.Snippets);

        Assert.All(ConversationSearch.Closed(all, keys, " "), f => Assert.False(f.Found)); // nothing looked for
    }

    [Fact]
    public void A_folder_is_new_to_the_index_once()
    {
        var index = new ConversationIndex([], new SealedConversationCache(Vault.Open(_dir)), new Own(), TimeProvider.System);

        Assert.True(index.SawFolder(@"D:\work"));
        Assert.False(index.SawFolder(@"D:\work"));
        Assert.False(index.SawFolder(" "));
    }

    private sealed class Source(string agent, string folder = @"D:\work") : IConversationSource
    {
        public List<ConversationFile> Files { get; } = [];
        public List<string> Read { get; } = [];

        public string Agent => agent;

        public bool Complete { get; set; } = true;

        public ConversationListing? List(IReadOnlyCollection<string> folders) => new(Files.ToArray(), Complete);

        Conversation? IConversationSource.Read(ConversationFile file)
        {
            Read.Add(file.Session);
            return C(file.Session, "about " + file.Session, folder, file.Written, agent: agent, turns: [(Speaker.You, "hello " + file.Session)]);
        }
    }

    private sealed class Own : IOwnConversations
    {
        public HashSet<string> Sessions { get; } = [];

        public bool Contains(string agent, string session) => Sessions.Contains(session);

        public bool Add(string agent, string session) => Sessions.Add(session);
    }

    [Fact]
    public void Only_changed_transcripts_are_read_again_gone_ones_drop_and_the_cache_survives_a_restart()
    {
        var vault = Vault.Open(_dir);
        var source = new Source(AgentKinds.Claude);
        source.Files.AddRange([new ConversationFile("k1", "s1", 10, Now), new ConversationFile("k2", "s2", 10, Now)]);
        var index = new ConversationIndex([source], new SealedConversationCache(vault), new Own(), TimeProvider.System);

        Assert.True(index.Refresh());
        source.Files[0] = source.Files[0] with { Size = 20 };
        source.Files.RemoveAt(1);
        Assert.True(index.Refresh());
        Assert.False(index.Refresh());

        Assert.Equal(["s1", "s2", "s1"], source.Read);
        Assert.Equal(["s1"], index.Search(new ConversationQuery("hello")).Hits.Select(h => h.Info.Session));

        var again = new ConversationIndex([new Source(AgentKinds.Claude)], new SealedConversationCache(vault), new Own(), TimeProvider.System);
        Assert.Equal(["s1"], again.Search(new ConversationQuery("hello")).Hits.Select(h => h.Info.Session)); // from the cache
        Assert.DoesNotContain("hello", File.ReadAllText(Path.Combine(vault.HistoryDirectory, "conversations.tmc")));
    }

    /// <summary>A clock that moves on by a step each time it's read.</summary>
    private sealed class Ticking(TimeSpan step) : TimeProvider
    {
        private DateTimeOffset _now = DateTimeOffset.FromUnixTimeMilliseconds(Now);

        public override DateTimeOffset GetUtcNow() => _now += step;
    }

    [Fact]
    public void A_first_read_tells_as_it_goes_and_a_search_meanwhile_finds_what_was_read_so_far()
    {
        var source = new Source(AgentKinds.Claude);
        source.Files.AddRange([new ConversationFile("k1", "s1", 10, Now), new ConversationFile("k2", "s2", 10, Now), new ConversationFile("k3", "s3", 10, Now)]);
        var index = new ConversationIndex([source], new SealedConversationCache(Vault.Open(_dir)), new Own(), new Ticking(ConversationIndex.ProgressGap));
        var seen = new List<int>();

        Assert.True(index.Refresh(() => seen.Add(index.Search(new ConversationQuery("hello")).Hits.Count)));

        Assert.Equal([1, 2, 3], seen);
    }

    [Fact]
    public void A_read_tells_no_more_often_than_the_gap()
    {
        var source = new Source(AgentKinds.Claude);
        source.Files.AddRange([new ConversationFile("k1", "s1", 10, Now), new ConversationFile("k2", "s2", 10, Now)]);
        var index = new ConversationIndex([source], new SealedConversationCache(Vault.Open(_dir)), new Own(), new Ticking(TimeSpan.FromMilliseconds(1)));
        var told = 0;

        index.Refresh(() => told++);

        Assert.Equal(0, told);
    }

    [Fact]
    public void Sessions_Termilly_started_count_as_background()
    {
        var source = new Source(AgentKinds.Claude);
        source.Files.Add(new ConversationFile("k1", "s1", 10, Now));
        var own = new Own();
        var index = new ConversationIndex([source], new SealedConversationCache(Vault.Open(_dir)), own, TimeProvider.System);
        index.Refresh();

        own.Add(AgentKinds.Claude, "s1");

        Assert.Empty(index.Search(new ConversationQuery("hello")).Hits);
        Assert.True(Assert.Single(index.Search(new ConversationQuery("hello", Background: true)).Hits).Info.Background);
    }

    [Fact]
    public void Termilly_own_sessions_are_kept_in_a_file_the_newest_kept()
    {
        Directory.CreateDirectory(_dir);
        var path = Path.Combine(_dir, "own.txt");
        var own = new OwnConversationsFile(path);
        Assert.True(own.Add(AgentKinds.Codex, "s1"));
        Assert.False(own.Add(AgentKinds.Codex, "s1"));

        var again = new OwnConversationsFile(path);
        Assert.True(again.Contains(AgentKinds.Codex, "s1"));
        Assert.False(again.Contains(AgentKinds.Claude, "s1"));
    }

    private sealed class LockedOnce(string agent) : IConversationSource
    {
        public bool Locked { get; set; }

        public long Size { get; set; } = 10;

        public string Agent => agent;

        public ConversationListing? List(IReadOnlyCollection<string> folders) => new([new ConversationFile("k1", "s1", Size, Now)]);

        public Conversation? Read(ConversationFile file) =>
            Locked ? throw new IOException("in use") : C(file.Session, "t", @"D:\work", Now, agent: agent, turns: [(Speaker.You, "hello")]);
    }

    [Fact]
    public void A_transcript_locked_for_a_moment_keeps_what_was_read_and_is_read_again_later()
    {
        var source = new LockedOnce(AgentKinds.Claude);
        var index = new ConversationIndex([source], new SealedConversationCache(Vault.Open(_dir)), new Own(), TimeProvider.System);
        index.Refresh();

        source.Locked = true;
        source.Size = 20; // written to while in use
        index.Refresh();
        Assert.Single(index.Search(new ConversationQuery("hello")).Hits);

        source.Locked = false;
        Assert.True(index.Refresh()); // not marked read: read again now it opens
    }

    [Fact]
    public void A_new_index_is_not_fresh_so_the_first_search_reads_the_transcripts()
    {
        var index = new ConversationIndex([new Source(AgentKinds.Claude)], new SealedConversationCache(Vault.Open(_dir)), new Own(), TimeProvider.System);
        Assert.False(index.Fresh);
        index.Refresh();
        Assert.True(index.Fresh);
    }

    [Fact]
    public void Conversations_run_in_the_temporary_folder_count_as_Termillys_own()
    {
        var temp = Path.Combine(_dir, "temp");
        var source = new Source(AgentKinds.Copilot, Path.Combine(temp, "naming"));
        source.Files.Add(new ConversationFile("k1", "s1", 10, Now));
        var index = new ConversationIndex([source], new SealedConversationCache(Vault.Open(_dir)), new Own(), TimeProvider.System, temporaryFolder: temp);
        index.Refresh();
        Assert.Empty(index.Search(new ConversationQuery("hello")).Hits);
        Assert.Single(index.Search(new ConversationQuery("hello", Background: true)).Hits);
    }

    [Fact]
    public void A_listing_that_isnt_complete_drops_only_what_it_says_is_removed()
    {
        var source = new Source(AgentKinds.OpenCode);
        source.Files.AddRange([new ConversationFile("k1", "s1", 0, Now), new ConversationFile("k2", "s2", 0, Now)]);
        var index = new ConversationIndex([source], new SealedConversationCache(Vault.Open(_dir)), new Own(), TimeProvider.System);
        index.Refresh();

        source.Complete = false;
        source.Files.RemoveAt(1);
        index.Refresh();

        Assert.Equal(2, index.Search(new ConversationQuery("hello")).Total);
    }

    [Fact]
    public void A_huge_since_means_all_of_it_rather_than_failing()
    {
        Assert.Equal(3, ConversationSearch.Search(All, new ConversationQuery("", SinceDays: 20_000_000), Now).Total);
    }
}
