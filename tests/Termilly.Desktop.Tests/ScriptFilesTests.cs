using System.IO;
using System.Text.Json;
using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Platform;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Tests;

/// <summary>Scripts from an agent's reply kept as files to run (Features/ScriptFiles.cs).</summary>
public sealed class ScriptFilesTests : IDisposable
{
    private readonly string _dir = Directory.CreateTempSubdirectory("termilly-scripts-").FullName;
    private readonly Sink _sink = new();
    private readonly ScriptFiles _scripts;

    public ScriptFilesTests() => _scripts = new ScriptFiles(new PageChannel(_sink), new Dialogs(Path.Combine(_dir, "picked")), _dir);

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private sealed class Sink : IPageSink
    {
        public string Last { get; private set; } = "";

        public void Send(string json) => Last = json;
    }

    private sealed class Dialogs(string? picked) : IFileDialogs
    {
        public Task<string?> PickCodeToSaveAsync(string fileName, string? folder) => Task.FromResult(picked);

        public Task<string?> PickFolderAsync(string title, string initial, string? over = null) => throw new NotSupportedException();
        public Task<IReadOnlyList<string>> PickFilesAsync(string title, string initial, string? over = null) => throw new NotSupportedException();
        public Task<string?> PickLayoutToSaveAsync(string fileName) => throw new NotSupportedException();
        public Task<string?> PickLayoutToOpenAsync() => throw new NotSupportedException();
        public Task<string?> PickZipToSaveAsync(string fileName) => throw new NotSupportedException();
        public Task<string?> PickTextToSaveAsync(string fileName, string? folder) => throw new NotSupportedException();
        public Task<string?> PickTextToOpenAsync() => throw new NotSupportedException();
        public Task<string?> PickMarkdownToOpenAsync() => throw new NotSupportedException();
        public Task<string?> PickRoleToOpenAsync() => throw new NotSupportedException();
        public Task<string?> PickRoleToSaveAsync(string fileName, string? folder) => throw new NotSupportedException();
        public Task<IReadOnlyList<string>> PickSchemesToOpenAsync() => throw new NotSupportedException();
        public Task<string?> PickPictureToOpenAsync() => throw new NotSupportedException();
        public Task<IReadOnlyList<string>> PickFilesAsync(string title) => throw new NotSupportedException();
    }

    private string? Keep(string text, string shell)
    {
        _scripts.Keep(new FromPage.ScriptKeep("r1", text, shell));
        using var answer = JsonDocument.Parse(_sink.Last);
        return answer.RootElement.GetProperty("path").GetString();
    }

    [Theory]
    [InlineData("powershell", ".ps1", "a\nb\n")]
    [InlineData("posix", ".sh", "a\nb\n")]
    [InlineData("cmd", ".cmd", "a\r\nb\r\n")]
    public void A_script_is_written_as_its_shell_reads_it(string shell, string extension, string written)
    {
        var file = Keep("a\r\nb", shell);
        Assert.NotNull(file);
        Assert.Equal(extension, Path.GetExtension(file));
        Assert.Equal(written, File.ReadAllText(file));
    }

    [Fact]
    public async Task Code_is_saved_where_the_user_says()
    {
        await _scripts.SaveAsync(new FromPage.ScriptSave("r1", "a\nb\n", "script.sh", null));
        Assert.Equal("a\nb\n", File.ReadAllText(Path.Combine(_dir, "picked")));
    }

    [Fact]
    public async Task Cancelling_the_dialog_saves_nothing()
    {
        await new ScriptFiles(new PageChannel(_sink), new Dialogs(null), _dir).SaveAsync(new FromPage.ScriptSave("r1", "a", "script.sh", null));
        Assert.Empty(Directory.GetFiles(_dir));
        Assert.Contains("script:kept", _sink.Last, StringComparison.Ordinal);
    }

    [Fact]
    public void A_separator_inside_a_comment_starts_no_new_line() =>
        Assert.Equal("# a\u2028rm b\n", File.ReadAllText(Keep("# a\u2028rm b", "posix")!));

    [Fact]
    public void Another_shell_writes_nothing()
    {
        Assert.Null(Keep("a", "..\\evil"));
        Assert.Empty(Directory.GetFiles(_dir));
    }

    [Fact]
    public void Those_of_yesterday_go()
    {
        var old = Keep("old", "posix")!;
        File.SetLastWriteTimeUtc(old, DateTime.UtcNow.AddDays(-2));
        var now = Keep("new", "posix");
        Assert.Equal([now!], Directory.GetFiles(_dir));
    }
}
