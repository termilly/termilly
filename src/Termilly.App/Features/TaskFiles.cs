using System.IO;
using System.Text;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Platform;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>Attaches files and pictures to To do tasks for the page, and shows and opens them (js/todofiles.js).</summary>
internal sealed class TaskFilesHandler(PageChannel page, TaskFileStore store, TodoLists lists, IFileDialogs dialogs, IDesktopShell desktop) : IMessageHandler
{
    private const string PickTitle = "Attach files";

    /// <summary>
    /// What opens in its own app. Anything else (a script, a program, a web page) is only shown in the file manager:
    /// an agent can attach files too, and opening one must never run it.
    /// </summary>
    private static readonly HashSet<string> Opens = new(
        [.. BackgroundPictures.Types.Keys, MediaTypes.Extensions.Text, MediaTypes.Extensions.Markdown, MediaTypes.Extensions.Json, ".log", ".csv", ".pdf", ".diff", ".patch", ".yml", ".yaml"],
        StringComparer.OrdinalIgnoreCase);

    private bool _swept;

    public void Register(MessageRouter router)
    {
        router.On<FromPage.TaskFilesFolder>(m => SendFolder(m.RequestId));
        router.On<FromPage.TaskFilesPick>(PickAsync);
        router.On<FromPage.TaskFilesAdd>((m, files) => Task.Run(() => Add(m.RequestId, m.Task, files ?? m.Paths ?? [])));
        router.On<FromPage.TaskFilesWrite>(m => Task.Run(() => Write(m)));
        router.On<FromPage.TaskFilesPicture>(m => Task.Run(() => SendPicture(m)));
        router.On<FromPage.TaskFilesOpen>(m => Open(m.Task, m.Name));
    }

    /// <summary>The page asks once its lists are in, before it can attach anything: that's when what no task has goes.</summary>
    internal void SendFolder(string? requestId)
    {
        if (!_swept && lists.FilesByTask() is { } kept)
        {
            _swept = true;
            store.Sweep(kept);
        }
        page.Post(new ToPage.TaskFilesFolder(requestId, store.Folder));
    }

    private async Task PickAsync(FromPage.TaskFilesPick m) =>
        Add(m.RequestId, m.Task, await dialogs.PickFilesAsync(PickTitle).ConfigureAwait(false));

    /// <summary>Attaches each file that can be; one that can't doesn't keep the others out.</summary>
    internal void Add(string? requestId, string task, IReadOnlyList<string> paths)
    {
        var added = new List<TaskFileView>();
        string? error = null;
        foreach (var path in paths)
        {
            error = TryKeep(() => store.Keep(task, path), added) ?? error;
        }
        page.Post(new ToPage.TaskFilesAdded(requestId, added, error));
    }

    internal void Write(FromPage.TaskFilesWrite m)
    {
        var added = new List<TaskFileView>();
        var error = TryKeep(() => store.Write(m.Task, m.Name, m.Data is null ? Encoding.UTF8.GetBytes(m.Text ?? string.Empty) : Convert.FromBase64String(m.Data)), added);
        page.Post(new ToPage.TaskFilesAdded(m.RequestId, added, error));
    }

    /// <summary>Why a file couldn't be kept; null when it was.</summary>
    private static string? TryKeep(Func<KeptTaskFile> keep, List<TaskFileView> added)
    {
        try
        {
            var kept = keep();
            added.Add(new TaskFileView(kept.Name, kept.Size));
            return null;
        }
        catch (Exception e) when (Storage.IsFileError(e) || e is InvalidDataException or FormatException or ArgumentException)
        {
            return e.Message;
        }
    }

    internal void SendPicture(FromPage.TaskFilesPicture m)
    {
        string? picture = null;
        try
        {
            picture = store.Picture(m.Task, m.Name) is { } p ? $"data:{p.Type};base64,{Convert.ToBase64String(p.Content)}" : null;
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            picture = null; // it shows as a file, not a picture
        }
        page.Post(new ToPage.TaskFilesPicture(m.RequestId, picture));
    }

    internal void Open(string task, string name)
    {
        if (store.PathOf(task, name) is not { } path)
        {
            return;
        }
        if (Opens.Contains(Path.GetExtension(path)))
        {
            desktop.OpenFile(path);
        }
        else
        {
            desktop.RevealFile(path);
        }
    }
}
