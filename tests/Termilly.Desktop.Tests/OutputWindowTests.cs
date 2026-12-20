using System.Collections.Concurrent;
using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;

namespace Termilly.Desktop.Tests;

public sealed class OutputWindowTests
{
    [Fact]
    public void First_write_is_immediate_then_small_reads_share_a_message_until_parsed()
    {
        var sent = new ConcurrentQueue<ToPage.Output>();
        using var window = new OutputWindow("t", sent.Enqueue);
        window.Write(">");
        var first = Assert.Single(sent);
        Assert.Equal(">", first.Data);
        const int count = 10000;
        for (var i = 0; i < count; i++)
        {
            window.Write("x");
        }
        Assert.Single(sent);
        window.Parsed(first.Sequence);
        Assert.Equal(new string('x', count), sent.Last().Data);
        Assert.Equal(2, sent.Count);
    }

    [Fact]
    public void Exit_flushes_trailing_data_once_and_a_late_reply_cannot_flush_a_replacement()
    {
        var sent = new ConcurrentQueue<ToPage.Output>();
        using (var window = new OutputWindow("t", sent.Enqueue))
        {
            window.Write("a");
            window.Write("b");
        }
        using var next = new OutputWindow("t", sent.Enqueue);
        next.Write("c");
        next.Write("d");
        next.Parsed(sent.First().Sequence);
        Assert.Equal("abc", string.Concat(sent.Select(m => m.Data)));
        next.Parsed(sent.Last().Sequence);
        Assert.Equal("abcd", string.Concat(sent.Select(m => m.Data)));
    }

    [Fact]
    public async Task Full_window_waits_for_the_parser_and_resumes_in_order()
    {
        var sent = new ConcurrentQueue<ToPage.Output>();
        using var window = new OutputWindow("t", sent.Enqueue);
        var batch = new string('a', OutputWindow.BatchChars);
        for (var i = 0; i < OutputWindow.Window; i++)
        {
            window.Write(batch);
        }
        // A burst is held for the page without holding the program up, until HeldChars wait.
        var held = new string('b', OutputWindow.HeldChars - OutputWindow.BatchChars);
        window.Write(held);
        Assert.Equal(OutputWindow.Window, sent.Count);
        var final = new string('c', OutputWindow.BatchChars);
        var write = Task.Run(() => window.Write(final));
        await Task.Delay(30);
        Assert.False(write.IsCompleted);
        window.Parsed(sent.First().Sequence);
        await write.WaitAsync(TimeSpan.FromSeconds(2));
        var expected = string.Concat(Enumerable.Repeat(batch, OutputWindow.Window)) + held + final;
        Assert.StartsWith(string.Concat(sent.Select(m => m.Data)), expected, StringComparison.Ordinal);
        Assert.True(sent.Count > OutputWindow.Window);
    }
}
