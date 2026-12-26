using Termilly.Desktop.Features;

namespace Termilly.Desktop.Tests;

/// <summary>A shell started before the page was up: its resume command, its answers, and the page taking it over.</summary>
public sealed class EarlyShellTests
{
    private const string Command = "claude --resume 0f8e2c1a-1111-2222-3333-444455556666";
    private const string VersionReply = "\u001bP>|Termilly 9.9.9\u001b\\";
    private static readonly TimeSpan Wait = TimeSpan.FromSeconds(5);

    /// <summary>A shell that keeps what's typed into it.</summary>
    private sealed class FakeShell : IShellSession
    {
        private readonly List<string> _typed = [];
        public int ProcessId => 1;
        public IReadOnlyList<string> Typed { get { lock (_typed) { return [.. _typed]; } } }
        public void Write(string text) { lock (_typed) { _typed.Add(text); } }
        public void Resize(int columns, int rows) { }
        public void Dispose() { }
    }

    private static (EarlyShell Early, FakeShell Shell) Started()
    {
        var shell = new FakeShell();
        return (new EarlyShell(Command, VersionReply, 80, 24) { Session = shell }, shell);
    }

    private static void WaitFor(Func<bool> done)
    {
        var until = DateTime.UtcNow + Wait;
        while (!done() && DateTime.UtcNow < until)
        {
            Thread.Sleep(10);
        }
    }

    [Fact]
    public void The_command_is_typed_once_at_the_first_prompt()
    {
        var (early, shell) = Started();
        early.Print("Windows PowerShell\r\n");
        Assert.Empty(shell.Typed);
        early.Print("\u001b]133;A\u0007PS C:\\> \u001b]133;B\u0007");
        early.Print("\u001b]133;A\u0007PS C:\\> \u001b]133;B\u0007");
        WaitFor(() => shell.Typed.Count > 0);
        Thread.Sleep(PromptTiming.AtPromptMs * 2);
        Assert.Equal([$"{Command}\r"], shell.Typed);
    }

    [Fact]
    public void A_mark_split_between_two_chunks_is_seen()
    {
        var (early, shell) = Started();
        early.Print("PS> \u001b]13");
        early.Print("3;B\u0007");
        WaitFor(() => shell.Typed.Count > 0);
        Assert.Equal([$"{Command}\r"], shell.Typed);
    }

    [Fact]
    public void The_version_query_is_answered_until_the_page_takes_over()
    {
        var (early, shell) = Started();
        early.Print("\u001b[>0q");
        Assert.Contains(VersionReply, shell.Typed);
        early.Take(_ => { }, _ => { }, _ => { });
        early.Print("\u001b[>0q");
        Assert.Single(shell.Typed, VersionReply);
    }

    private const string ForegroundAsked = "\u001b]10;?\u001b\\";
    private const string BackgroundAsked = "\u001b]11;?\u0007";
    private const string ForegroundReply = "\u001b]10;rgb:cece/c0c0/9d9d\u001b\\";
    private const string BackgroundReply = "\u001b]11;rgb:2828/2828/2828\u001b\\";

    private static (EarlyShell Early, FakeShell Shell) StartedWithColors(string? background = "#28282800", int answersForSeconds = 30)
    {
        var shell = new FakeShell();
        return (new EarlyShell(Command, VersionReply, 80, 24)
        {
            Session = shell,
            Colors = TerminalColors.Of("#cec09d", background),
            AnswersColorsFor = TimeSpan.FromSeconds(answersForSeconds),
        }, shell);
    }

    /// <summary>What the page is sent of <paramref name="output"/> once it has taken the shell over.</summary>
    private static string ShownAfterTake(EarlyShell early, string output)
    {
        var shown = "";
        early.Take(data => shown += data, _ => { }, _ => { });
        early.Print(output);
        return shown;
    }

    [Fact]
    public void The_colours_asked_for_are_answered_before_the_page_takes_over()
    {
        var (early, shell) = StartedWithColors();
        early.Print($"a{ForegroundAsked}{BackgroundAsked}b");
        Assert.Equal([ForegroundReply, BackgroundReply], shell.Typed);
    }

    [Fact]
    public void The_colours_asked_for_while_the_page_is_busy_are_answered_at_once_and_not_by_the_page_too()
    {
        // Codex asked as the page wrote its saved output: the page's answer came too late, and Codex took it as typed.
        var (early, shell) = StartedWithColors();
        Assert.Equal("ab", ShownAfterTake(early, $"a{ForegroundAsked}{BackgroundAsked}b"));
        Assert.Equal([ForegroundReply, BackgroundReply], shell.Typed);
    }

    [Fact]
    public void The_page_answers_for_the_colours_later_as_the_theme_may_have_changed()
    {
        var (early, shell) = StartedWithColors(answersForSeconds: 0);
        Assert.Equal(ForegroundAsked, ShownAfterTake(early, ForegroundAsked));
        Assert.Empty(shell.Typed);
    }

    [Fact]
    public void Colours_it_does_not_know_and_colours_being_set_are_left_to_the_page()
    {
        var (early, shell) = StartedWithColors(background: "rgb(40, 40, 40)");
        const string output = BackgroundAsked + "\u001b]11;#101010\u0007";
        Assert.Equal(output, ShownAfterTake(early, output));
        Assert.Empty(shell.Typed);
    }

    [Fact]
    public void A_colour_question_split_between_chunks_anywhere_is_answered_once()
    {
        for (var at = 1; at < ForegroundAsked.Length; at++)
        {
            var (early, shell) = StartedWithColors();
            var shown = "";
            early.Take(data => shown += data, _ => { }, _ => { });
            early.Print("a" + ForegroundAsked[..at]);
            early.Print(ForegroundAsked[at..] + "b");
            Assert.Equal([ForegroundReply], shell.Typed);
            Assert.Equal("ab", shown);
        }
    }

    [Fact]
    public void What_only_began_like_a_colour_question_still_reaches_the_page()
    {
        var (early, _) = StartedWithColors();
        var shown = "";
        early.Take(data => shown += data, _ => { }, _ => { });
        early.Print("a\u001b");
        early.Print("[1mb");
        Assert.Equal("a\u001b[1mb", shown);
    }

    [Fact]
    public void The_colours_are_answered_before_the_page_takes_the_output_which_may_wait_for_it()
    {
        var (early, shell) = StartedWithColors();
        var answered = 0;
        early.Take(_ => answered = shell.Typed.Count, _ => { }, _ => { });
        early.Print(ForegroundAsked + "b");
        Assert.Equal(1, answered);
    }

    [Fact]
    public void A_shell_asking_where_its_cursor_is_is_answered_at_once_until_the_page_takes_over()
    {
        // PowerShell asks as it starts, and waits about 11 s for an answer that doesn't come.
        var (early, shell) = Started();
        early.Print("\u001b[6n");
        Assert.Equal(["\u001b[1;1R"], shell.Typed);
        early.Print("\u001b[c");
        Assert.Equal(["\u001b[1;1R", "\u001b[?1;2c"], shell.Typed);
        early.Take(_ => { }, _ => { }, _ => { });
        early.Print("\u001b[6n");
        Assert.Equal(2, shell.Typed.Count); // the page answers now
    }

    [Fact]
    public void A_query_is_answered_once_however_the_output_comes()
    {
        var (early, shell) = Started();
        // Split between two chunks: answered when it's whole.
        early.Print("x\u001b[>");
        early.Print("0q");
        Assert.Equal([VersionReply], shell.Typed);
        // Still in the tail kept from before: not answered again.
        early.Print("y");
        Assert.Single(shell.Typed);
        // Asked twice in one chunk: answered twice.
        early.Print("\u001b[>0q..\u001b[>0q");
        Assert.Equal(3, shell.Typed.Count);
    }

    [Fact]
    public void Where_the_cursor_is_is_answered_where_the_output_left_it()
    {
        // PowerShell asks again at its prompt: after it, not the top left. The mark draws nothing.
        var (early, shell) = Started();
        early.Print("\u001b]133;A\u0007PS /home/me> \u001b[6n");
        Assert.Equal(["\u001b[1;14R"], shell.Typed);
        // After the typed command and its line break, in a later chunk.
        early.Print("claude --resume x\r\n");
        early.Print("\u001b[6n");
        Assert.Equal("\u001b[2;1R", shell.Typed[^1]);
    }

    [Fact]
    public void Answers_go_in_the_order_asked_and_wait_for_the_session()
    {
        // Asked before the shell's session is known (its output came first): answered once it is.
        var shell = new FakeShell();
        var early = new EarlyShell(Command, VersionReply, 80, 24);
        early.Print("\u001b[c\u001b[6n");
        Assert.Empty(shell.Typed);
        early.Session = shell;
        Assert.Equal(["\u001b[?1;2c", "\u001b[1;1R"], shell.Typed);
    }

    [Fact]
    public void On_Windows_the_console_host_answers_where_the_cursor_is_not_it()
    {
        var shell = new FakeShell();
        var early = new EarlyShell(Command, VersionReply, 80, 24, answersTerminal: false) { Session = shell };
        early.Print("\u001b[6n\u001b[c\u001b[>0q");
        Assert.Equal([VersionReply], shell.Typed);
    }

    [Fact]
    public void What_it_printed_is_replayed_first_then_the_rest_goes_live()
    {
        var (early, _) = Started();
        early.Print("one ");
        early.Print("two ");
        var replayed = new List<string>();
        var live = new List<string>();
        early.Take(live.Add, replayed.Add, _ => { });
        early.Print("three");
        Assert.Equal(["one two "], replayed);
        Assert.Equal(["three"], live);
    }

    [Fact]
    public void An_agent_report_before_the_page_takes_over_is_told_after_the_replay()
    {
        var (early, _) = Started();
        var heard = new List<string>();
        Assert.True(early.Keep(() => heard.Add("SessionStart")));
        early.Take(_ => heard.Add("live"), _ => heard.Add("replay"), _ => { });
        Assert.False(early.Keep(() => heard.Add("late")));
        Assert.Equal(["SessionStart"], heard);
    }

    [Fact]
    public void An_exit_before_the_page_takes_over_is_told_after_the_replay()
    {
        var (early, _) = Started();
        early.Print("No conversation found");
        early.Exited(1);
        var heard = new List<string>();
        early.Take(_ => heard.Add("live"), _ => heard.Add("replay"), code => heard.Add($"exit {code}"));
        Assert.Equal(["replay", "exit 1"], heard);
    }

    /// <summary>A shell at its prompt that has had its command typed, its agent loading.</summary>
    private static EarlyShell Typed()
    {
        var (early, shell) = Started();
        early.Print("\u001b]133;A\u0007PS C:\\> \u001b]133;B\u0007");
        WaitFor(() => shell.Typed.Count > 0);
        return early;
    }

    /// <summary>The rule over Claude Code's prompt box, and the box's own row.</summary>
    private static readonly string Rule = new('\u2500', 80);
    private static readonly string Box = $"{Rule}\r\n\u276F ";

    /// <summary>Whether an agent that prints these chunks counts as drawn.</summary>
    private static bool DrawnBy(params string[] chunks)
    {
        var early = Typed();
        foreach (var chunk in chunks)
        {
            early.Print(chunk);
        }
        var drawn = false;
        early.WhenDrawn(() => drawn = true, TimeSpan.FromSeconds(30));
        return drawn;
    }

    [Fact]
    public void Its_prompt_box_is_seen_with_either_mark()
    {
        Assert.True(DrawnBy(Box));
        // Claude Code on Windows, where TERM isn't set: a plain ">".
        Assert.True(DrawnBy($"{Rule}\r\n> \u001b[138C"));
        // Coloured, with a no-break space, and the row reached by a cursor move.
        Assert.True(DrawnBy($"\u001b[90m{Rule}\u001b[39m\r\u001b[1B\u001b[2m\u276F\u00a0"));
        // Indented under its rule.
        Assert.True(DrawnBy($"{Rule}\r\n  \u276F "));
    }

    [Fact]
    public void Its_prompt_box_is_seen_when_it_comes_in_parts()
    {
        Assert.True(DrawnBy(Rule, "\r\n> \u001b[138C"));
        Assert.True(DrawnBy(Rule, "\u001b[39m\r", "\n", ">", " "));
    }

    [Fact]
    public void A_mark_in_the_conversation_is_not_its_prompt_box()
    {
        Assert.False(DrawnBy("It looks for a \"\u276F\" at the start of the line.\r\n"));
        Assert.False(DrawnBy("\r\n\u001b[100m\u276F \u001b[97man earlier prompt\u001b[39m\r\n"));
        Assert.False(DrawnBy($"{Rule}\r\n\r\n> an earlier prompt\r\n"));
        Assert.False(DrawnBy("PS C:\\> claude\r\n"));
        // On the rule's own row, or under a short line.
        Assert.False(DrawnBy($"{Rule}> "));
        Assert.False(DrawnBy($"{Rule}\r> "));
        Assert.False(DrawnBy("a \u2500\u2500\u2500\r\n> quoted"));
    }

    [Fact]
    public void A_rule_with_much_after_it_and_no_box_is_looked_through_quickly()
    {
        var early = Typed();
        var output = Rule + string.Concat(Enumerable.Repeat("\u001b[39m\r", 50_000));
        var took = System.Diagnostics.Stopwatch.StartNew();
        early.Print(output);
        Assert.True(took.Elapsed < Wait, $"took {took.Elapsed}");
    }

    [Fact]
    public void Its_agent_is_drawn_once_its_prompt_box_shows()
    {
        var early = Typed();
        var drawn = 0;
        early.WhenDrawn(() => Interlocked.Increment(ref drawn), TimeSpan.FromSeconds(30));
        early.Print("Resuming the session\r\n");
        Assert.Equal(0, drawn);
        early.Print($"{Box}\r\n");
        early.Print(Box);
        WaitFor(() => Volatile.Read(ref drawn) > 0);
        Thread.Sleep(50);
        Assert.Equal(1, Volatile.Read(ref drawn));
    }

    [Fact]
    public void Its_agent_heard_starting_its_session_is_drawn_too()
    {
        var early = Typed();
        var drawn = 0;
        early.WhenDrawn(() => Interlocked.Increment(ref drawn), TimeSpan.FromSeconds(30));
        early.AgentUp();
        WaitFor(() => Volatile.Read(ref drawn) > 0);
        early.Print(Box);
        Thread.Sleep(50);
        Assert.Equal(1, Volatile.Read(ref drawn));
    }

    [Fact]
    public void An_agent_drawn_already_or_gone_is_drawn_at_once()
    {
        var early = Typed();
        early.Print(Box);
        var drawn = false;
        early.WhenDrawn(() => drawn = true, TimeSpan.FromSeconds(30));
        Assert.True(drawn);

        var ended = Typed();
        ended.Exited(1);
        var told = false;
        ended.WhenDrawn(() => told = true, TimeSpan.FromSeconds(30));
        Assert.True(told);
    }

    [Fact]
    public void An_agent_that_never_draws_its_box_is_given_up_on_after_a_while()
    {
        var early = Typed();
        var drawn = 0;
        early.WhenDrawn(() => Interlocked.Increment(ref drawn), TimeSpan.FromMilliseconds(100));
        WaitFor(() => Volatile.Read(ref drawn) > 0);
        early.Print(Box);
        Thread.Sleep(50);
        Assert.Equal(1, Volatile.Read(ref drawn));
    }
}
