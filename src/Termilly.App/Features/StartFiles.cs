using System.IO;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Platform;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>The Markdown files a team run's start page takes: picked in the open dialog, or dropped on the page.</summary>
internal sealed class StartFilesHandler(PageChannel page, IFileDialogs dialogs) : IMessageHandler
{
    public void Register(MessageRouter router)
    {
        router.On<FromPage.StartFilesPick>(m => PickAsync(m.RequestId));
        router.On<FromPage.StartFilesRead>((m, files) => ReadAsync(m.RequestId, files ?? m.Paths ?? []));
    }

    internal async Task PickAsync(string? requestId)
    {
        var path = await dialogs.PickMarkdownToOpenAsync().ConfigureAwait(false);
        await ReadAsync(requestId, path is null ? [] : [path]).ConfigureAwait(false);
    }

    internal Task ReadAsync(string? requestId, IReadOnlyList<string> paths)
    {
        page.Post(new ToPage.StartFilesFound(requestId, [.. paths.Select(StartFiles.Describe).OfType<StartFile>()]));
        return Task.CompletedTask;
    }
}

/// <summary>What the start page needs to know about a Markdown file.</summary>
internal static class StartFiles
{
    /// <summary>The file with its line count; null when it isn't Markdown or can't be read.</summary>
    public static StartFile? Describe(string path)
    {
        if (string.IsNullOrWhiteSpace(path) || !NotepadFiles.Markdown.Patterns.Any(p => path.EndsWith(p[1..], StringComparison.OrdinalIgnoreCase)))
        {
            return null;
        }
        try
        {
            return new StartFile(path, LineCount(File.ReadAllText(path)));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException)
        {
            return null;
        }
    }

    /// <summary>The lines in the text: a last line without a newline counts, an empty text has none.</summary>
    public static int LineCount(string text)
    {
        var lines = text.Split('\n').Length;
        return text.Length == 0 ? 0 : text.EndsWith('\n') ? lines - 1 : lines;
    }
}
