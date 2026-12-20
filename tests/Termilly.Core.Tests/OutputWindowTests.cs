using System.Diagnostics;
using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;

namespace Termilly.Core.Tests;

/// <summary>
/// A terminal's output on its way to the page (OutputWindow.cs): batched while the page is still parsing, and a burst
/// (an agent drawing its whole conversation as it resumes) doesn't stall the program while the page is busy.
/// </summary>
public sealed class OutputWindowTests
{
    private static readonly string Chunk = new('x', OutputWindow.BatchChars);

    [Fact]
    public void A_burst_while_the_page_is_busy_doesnt_hold_the_program_up()
    {
        var posted = new List<ToPage.Output>();
        using var window = new OutputWindow("t1", posted.Add);
        var clock = Stopwatch.StartNew();
        // Nearly all that is held, with no page reply at all: the page is busy starting.
        for (var i = 0; i < OutputWindow.HeldChars / OutputWindow.BatchChars - 1; i++)
        {
            window.Write(Chunk);
        }
        Assert.True(clock.ElapsedMilliseconds < 200, $"writing took {clock.ElapsedMilliseconds} ms");
    }

    [Fact]
    public void What_was_held_comes_in_order_once_the_page_has_parsed()
    {
        var posted = new List<ToPage.Output>();
        using var window = new OutputWindow("t1", posted.Add);
        window.Write("a");
        window.Write("b");
        window.Write("c");
        Assert.Equal("a", Assert.Single(posted).Data);
        window.Parsed(posted[0].Sequence);
        Assert.Equal("abc", string.Concat(posted.Select(p => p.Data)));
    }

    [Fact]
    public void Endless_output_the_page_doesnt_take_still_slows_the_program_down()
    {
        var posted = new List<ToPage.Output>();
        using var window = new OutputWindow("t1", posted.Add);
        var clock = Stopwatch.StartNew();
        for (var i = 0; i < OutputWindow.HeldChars / OutputWindow.BatchChars + OutputWindow.Window * 2; i++)
        {
            window.Write(Chunk);
        }
        // Past what's held, each write waits for the page (or its recovery) again.
        Assert.True(clock.ElapsedMilliseconds >= 400, $"writing took only {clock.ElapsedMilliseconds} ms");
    }

    [Fact]
    public void While_the_page_says_nothing_only_a_batch_at_a_time_goes_to_it()
    {
        var posted = new List<ToPage.Output>();
        using var window = new OutputWindow("t1", data => { lock (posted) { posted.Add(data); } });
        for (var i = 0; i < OutputWindow.HeldChars / OutputWindow.BatchChars - 1; i++)
        {
            window.Write(Chunk);
        }
        Thread.Sleep(2300); // every batch sent given up on, and no reply
        lock (posted)
        {
            Assert.All(posted, p => Assert.True(p.Data.Length <= OutputWindow.BatchChars));
        }
    }
}
