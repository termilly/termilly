using System.Collections.Concurrent;
using System.IO;
using System.Text.Json;
using Termilly.Desktop.Features;
using Termilly.Desktop.Platform;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Tests;

/// <summary>The Markdown files a team run's start page takes (Features/StartFiles.cs): picked in a dialog, or dropped on the page.</summary>
public sealed class StartFilesTests : IDisposable
{
    private readonly string _dir = Directory.CreateTempSubdirectory("termilly-startfiles-").FullName;
    private readonly Sink _sink = new();
    private readonly Dialogs _dialogs = new();
    private readonly StartFilesHandler _files;

    public StartFilesTests() => _files = new StartFilesHandler(new PageChannel(_sink), _dialogs);

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private sealed class Sink : IPageSink
    {
        public ConcurrentQueue<string> Sent { get; } = [];

        public void Send(string json) => Sent.Enqueue(json);
    }

    private sealed class Dialogs : IFileDialogs
    {
        public string? Picked { get; set; }

        public Task<string?> PickMarkdownToOpenAsync() => Task.FromResult(Picked);

        public Task<string?> PickTextToOpenAsync() => throw new NotSupportedException();
        public Task<string?> PickFolderAsync(string title, string initial, string? over = null) => throw new NotSupportedException();

        public Task<IReadOnlyList<string>> PickFilesAsync(string title, string initial, string? over = null) => throw new NotSupportedException();

        public Task<string?> PickLayoutToSaveAsync(string fileName) => throw new NotSupportedException();
        public Task<string?> PickLayoutToOpenAsync() => throw new NotSupportedException();
        public Task<string?> PickZipToSaveAsync(string fileName) => throw new NotSupportedException();
        public Task<string?> PickTextToSaveAsync(string fileName, string? folder) => throw new NotSupportedException();
        public Task<IReadOnlyList<string>> PickSchemesToOpenAsync() => throw new NotSupportedException();
        public Task<string?> PickRoleToOpenAsync() => throw new NotSupportedException();
        public Task<string?> PickRoleToSaveAsync(string fileName, string? folder) => throw new NotSupportedException();
        public Task<string?> PickCodeToSaveAsync(string fileName, string? folder) => throw new NotSupportedException();
        public Task<string?> PickPictureToOpenAsync() => throw new NotSupportedException();
        public Task<IReadOnlyList<string>> PickFilesAsync(string title) => throw new NotSupportedException();
    }

    private string File(string name, string text)
    {
        var path = Path.Combine(_dir, name);
        System.IO.File.WriteAllText(path, text);
        return path;
    }

    private JsonElement Found()
    {
        Assert.True(_sink.Sent.TryDequeue(out var json));
        var message = JsonElement.Parse(json);
        Assert.Equal("startFiles:found", message.GetProperty("type").GetString());
        return message;
    }

    private static (string Path, int Lines)[] Listed(JsonElement message) =>
        [.. message.GetProperty("files").EnumerateArray().Select(f => (f.GetProperty("path").GetString()!, f.GetProperty("lines").GetInt32()))];

    [Fact]
    public async Task A_picked_file_comes_back_with_its_line_count()
    {
        _dialogs.Picked = File("plan.md", "# Plan\n\nOne\nTwo\n");

        await _files.PickAsync("r1");

        var found = Found();
        Assert.Equal("r1", found.GetProperty("requestId").GetString());
        Assert.Equal([(_dialogs.Picked, 4)], Listed(found));
    }

    [Fact]
    public async Task A_cancelled_dialog_answers_with_no_files()
    {
        await _files.PickAsync("r2");

        Assert.Empty(Listed(Found()));
    }

    [Fact]
    public async Task Dropped_files_keep_only_the_Markdown_ones_that_can_be_read()
    {
        var plan = File("a.md", "one");
        var notes = File("b.markdown", "x\ny");
        var text = File("c.txt", "no");
        var gone = Path.Combine(_dir, "gone.md");

        await _files.ReadAsync("r3", [plan, text, gone, notes, "", "bad\0path.md"]);

        Assert.Equal([(plan, 1), (notes, 2)], Listed(Found()));
    }

    [Fact]
    public async Task A_file_with_no_final_newline_counts_its_last_line()
    {
        Assert.Equal(3, StartFiles.LineCount("a\nb\nc"));
        Assert.Equal(3, StartFiles.LineCount("a\r\nb\r\nc\r\n"));
        Assert.Equal(0, StartFiles.LineCount(""));
        await Task.CompletedTask;
    }
}
