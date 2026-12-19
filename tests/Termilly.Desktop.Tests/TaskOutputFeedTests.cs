using System.Collections.Concurrent;
using System.IO;
using System.Text;
using System.Text.Json.Nodes;
using Termilly.Desktop.Features;
using Termilly.Desktop.Platform;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Tests;

/// <summary>
/// Background tasks' output, live for the task viewer (TaskOutputFeed.cs): a followed file starts with all it has (its
/// end only past the limit), then each piece written is sent; only task output files are read.
/// </summary>
public sealed class TaskOutputFeedTests : IDisposable
{
    private const string Known = "C:/tmp/claude/p/s/tasks/one.output";
    private const string Other = "C:/Users/me/secrets.txt";

    private readonly Sink _sink = new();
    private readonly MemoryFiles _files = new();
    private readonly TaskOutputFeed _feed;

    public TaskOutputFeedTests() => _feed = new TaskOutputFeed(new PageChannel(_sink), new OnlyKnown(), _files, new Clock());

    public void Dispose() => _feed.Dispose();

    private sealed class Sink : IPageSink
    {
        public ConcurrentQueue<string> Sent { get; } = [];
        public void Send(string json) => Sent.Enqueue(json);
    }

    private sealed class OnlyKnown : ITaskFiles
    {
        public bool Knows(string path) => path == Known;
    }

    /// <summary>Files in memory, written as a task writes its output.</summary>
    private sealed class MemoryFiles : IOutputFiles
    {
        public Dictionary<string, byte[]> Files { get; } = [];
        public void Write(string path, string text) => Files[path] = [.. Files.GetValueOrDefault(path) ?? [], .. Encoding.UTF8.GetBytes(text)];
        public long? Length(string path) => Files.TryGetValue(path, out var bytes) ? bytes.Length : null;
        public byte[]? Read(string path, long offset, int count) =>
            Files.TryGetValue(path, out var bytes) ? bytes.AsSpan((int)offset, (int)Math.Min(count, bytes.Length - offset)).ToArray() : null;
    }

    /// <summary>A clock whose timer never fires on its own: the test ticks.</summary>
    private sealed class Clock : TimeProvider
    {
        public override ITimer CreateTimer(TimerCallback callback, object? state, TimeSpan dueTime, TimeSpan period) => new Never();

        private sealed class Never : ITimer
        {
            public bool Change(TimeSpan dueTime, TimeSpan period) => true;
            public void Dispose() { }
            public ValueTask DisposeAsync() => ValueTask.CompletedTask;
        }
    }

    /// <summary>What the page was sent, in order: each piece's text and whether it started again.</summary>
    private List<(string Text, bool Reset)> Sent()
    {
        var sent = new List<(string, bool)>();
        while (_sink.Sent.TryDequeue(out var json))
        {
            var message = JsonNode.Parse(json)!;
            Assert.Equal("agent:taskOutput", message["type"]!.GetValue<string>());
            Assert.Equal(Known, message["path"]!.GetValue<string>());
            sent.Add((message["text"]!.GetValue<string>(), message["reset"]!.GetValue<bool>()));
        }
        return sent;
    }

    /// <summary>A piece the page was sent: earlier text (Before set) or the end and what's added, from byte At.</summary>
    private sealed record Piece(string Text, bool Reset, long At, long? Before);

    /// <summary>What the page was sent, in order, with where each piece starts.</summary>
    private List<Piece> Pieces()
    {
        var sent = new List<Piece>();
        while (_sink.Sent.TryDequeue(out var json))
        {
            var message = JsonNode.Parse(json)!;
            Assert.Equal(Known, message["path"]!.GetValue<string>());
            var earlier = message["type"]!.GetValue<string>() == "agent:taskOutputEarlier";
            sent.Add(new Piece(message["text"]!.GetValue<string>(), !earlier && message["reset"]!.GetValue<bool>(),
                message["at"]!.GetValue<long>(), earlier ? message["before"]!.GetValue<long>() : null));
        }
        return sent;
    }

    /// <summary>All of a file the page can reach by asking for earlier text until it's at the file's start.</summary>
    private string ReadBackToStart(long from)
    {
        var text = "";
        while (from > 0)
        {
            _feed.Earlier(Known, from);
            var piece = Assert.Single(Pieces());
            Assert.Equal(from, piece.Before);
            Assert.True(piece.At < from);
            (text, from) = (piece.Text + text, piece.At);
        }
        return text;
    }

    [Fact]
    public void A_log_past_the_limit_can_be_read_from_its_first_line_to_its_last_while_it_runs()
    {
        var line = new string('x', 100);
        var history = "first line\n" + string.Concat(Enumerable.Range(1, 170_000).Select(i => $"{i} {line}\n")) + "last line\n";
        Assert.True(Encoding.UTF8.GetByteCount(history) > TaskOutputLimits.KeptOutput);
        _files.Write(Known, history);
        _feed.Watch([Known]);
        var end = Pieces();
        Assert.True(end[0].Reset);
        Assert.True(end[0].At > 0);
        var shown = string.Concat(end.Select(p => p.Text));
        Assert.EndsWith("last line\n", shown);
        Assert.True(Encoding.UTF8.GetByteCount(shown) <= TaskOutputLimits.KeptOutput);

        _files.Write(Known, "live line\n");
        _feed.Tick();
        Assert.Equal([new Piece("live line\n", false, Encoding.UTF8.GetByteCount(history), null)], Pieces());

        Assert.Equal(history, ReadBackToStart(end[0].At) + shown);
    }

    [Fact]
    public void Earlier_text_is_the_same_while_the_file_grows()
    {
        var history = string.Concat(Enumerable.Range(1, 200_000).Select(i => $"{i} {new string('x', 90)}\n"));
        _files.Write(Known, history);
        _feed.Watch([Known]);
        var start = Pieces()[0].At;
        _files.Write(Known, string.Concat(Enumerable.Range(1, 50_000).Select(i => $"live {i}\n")));
        _feed.Tick();
        Assert.All(Pieces(), p => Assert.False(p.Reset));
        Assert.Equal(history[..(int)start], ReadBackToStart(start));
    }

    [Fact]
    public void A_log_of_one_line_past_the_limit_still_shows()
    {
        _files.Write(Known, new string('é', TaskOutputLimits.KeptOutput));
        _feed.Watch([Known]);
        var end = Pieces();
        Assert.All(end, p => Assert.DoesNotContain('�', p.Text));
        Assert.Equal(TaskOutputLimits.KeptOutput / 2, string.Concat(end.Select(p => p.Text)).Length);

        Assert.Equal(TaskOutputLimits.KeptOutput / 2, ReadBackToStart(end[0].At).Length);
    }

    [Fact]
    public void Earlier_text_of_a_file_not_followed_is_never_read()
    {
        _files.Write(Known, "one\n");
        _feed.Earlier(Known, 2);
        _feed.Watch([Known]);
        Pieces();
        _feed.Earlier(Other, 2);
        Assert.Empty(_sink.Sent);
    }

    [Fact]
    public void The_latest_end_is_sent_again_when_asked()
    {
        _files.Write(Known, "one\n");
        _feed.Watch([Known]);
        Pieces();
        _feed.Latest(Known);
        Assert.Equal([new Piece("one\n", true, 0, null)], Pieces());
    }

    [Fact]
    public void A_followed_file_starts_with_what_it_has_then_each_piece_added()
    {
        _files.Write(Known, "line one\n");
        _feed.Watch([Known]);
        Assert.Equal([("line one\n", true)], Sent());

        _files.Write(Known, "line two\n");
        _feed.Tick();
        _feed.Tick();
        Assert.Equal([("line two\n", false)], Sent());
    }

    [Fact]
    public void A_file_that_is_not_a_task_output_is_never_read()
    {
        _files.Write(Other, "token=secret");
        _feed.Watch([Other]);
        _feed.Tick();
        Assert.Empty(_sink.Sent);
    }

    [Fact]
    public void A_long_file_is_shown_whole_from_its_first_line()
    {
        var history = string.Concat(Enumerable.Range(1, 20_000).Select(i => $"line {i} of a long running task\n"));
        _files.Write(Known, history);
        _feed.Watch([Known]);
        var sent = Sent();
        Assert.True(sent[0].Reset);
        Assert.All(sent.Skip(1), s => Assert.False(s.Reset));
        Assert.Equal(history, string.Concat(sent.Select(s => s.Text)));
    }

    [Fact]
    public void A_file_past_the_limit_starts_from_its_first_whole_line()
    {
        var rest = new string('y', TaskOutputLimits.KeptOutput - 4) + "\n";
        _files.Write(Known, "cut line\n" + rest);
        _feed.Watch([Known]);
        Assert.Equal(rest, string.Concat(Sent().Select(s => s.Text)));
    }

    [Fact]
    public void A_big_piece_added_arrives_whole()
    {
        _files.Write(Known, "start\n");
        _feed.Watch([Known]);
        Sent();
        var piece = string.Concat(Enumerable.Range(1, 10_000).Select(i => $"more output {i}\n"));
        _files.Write(Known, piece);
        _feed.Tick();
        var sent = Sent();
        Assert.All(sent, s => Assert.False(s.Reset));
        Assert.Equal(piece, string.Concat(sent.Select(s => s.Text)));
    }

    [Fact]
    public void A_rewritten_file_starts_again()
    {
        _files.Write(Known, "first run, a long line\n");
        _feed.Watch([Known]);
        Sent();
        _files.Files[Known] = Encoding.UTF8.GetBytes("again\n");
        _feed.Tick();
        Assert.Equal([("again\n", true)], Sent());
    }

    [Fact]
    public void A_character_written_in_two_pieces_arrives_whole()
    {
        var euro = Encoding.UTF8.GetBytes("€");
        _files.Files[Known] = [.. Encoding.UTF8.GetBytes("price "), euro[0]];
        _feed.Watch([Known]);
        _files.Files[Known] = [.. _files.Files[Known], .. euro[1..], .. Encoding.UTF8.GetBytes("5\n")];
        _feed.Tick();
        Assert.Equal("price €5\n", string.Concat(Sent().Select(s => s.Text)));
    }

    [Fact]
    public void A_file_no_longer_asked_for_stops_being_followed()
    {
        _files.Write(Known, "one\n");
        _feed.Watch([Known]);
        _feed.Watch([]);
        Sent();
        _files.Write(Known, "two\n");
        _feed.Tick();
        Assert.Empty(_sink.Sent);
    }
}

/// <summary>Which files count as Claude Code's task output (ClaudeTaskOutput.Knows): the only ones the feed reads.</summary>
public sealed class ClaudeTaskFilesTests : IDisposable
{
    private readonly string _root = Directory.CreateTempSubdirectory("termilly-tasks-").FullName;

    public void Dispose() => Directory.Delete(_root, recursive: true);

    [Fact]
    public void Only_an_output_file_in_a_sessions_tasks_folder_counts()
    {
        var output = new ClaudeTaskOutput(_root);
        Assert.True(output.Knows(Path.Combine(_root, "claude", "proj", "sess", "tasks", "b1.output")));
        Assert.False(output.Knows(Path.Combine(_root, "claude", "proj", "sess", "tasks", "b1.txt")));
        Assert.False(output.Knows(Path.Combine(_root, "other", "proj", "sess", "tasks", "b1.output")));
        Assert.False(output.Knows(Path.Combine(_root, "claude", "proj", "sess", "notes", "b1.output")));
        Assert.False(output.Knows(Path.Combine(_root, "claude", "proj", "sess", "tasks", "..", "..", "..", "..", "x.output")));
        Assert.False(output.Knows(Path.Combine(Path.GetTempPath(), "elsewhere", "claude", "p", "s", "tasks", "b1.output")));
    }

    [Fact]
    public void A_task_file_behind_a_link_does_not_count()
    {
        var elsewhere = Directory.CreateDirectory(Path.Combine(_root, "elsewhere")).FullName;
        var session = Directory.CreateDirectory(Path.Combine(_root, "claude", "proj", "sess")).FullName;
        try
        {
            Directory.CreateSymbolicLink(Path.Combine(session, "tasks"), elsewhere);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // Windows without the right to make links: nothing to check here.
            return;
        }
        Assert.False(new ClaudeTaskOutput(_root).Knows(Path.Combine(session, "tasks", "b1.output")));
    }
}
