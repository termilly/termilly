using System.IO;
using System.Text;
using Termilly.Desktop.Features;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>A file kept with a To do task: the name it's kept under, and its size.</summary>
internal sealed record KeptTaskFile(string Name, long Size);

/// <summary>
/// The files and pictures attached to To do tasks: copies, each task's in a folder named after its id, so they stay when
/// the original goes and an agent can be given their paths (which is why they aren't encrypted, as the lists are). A
/// file taken off a task, and a deleted task's folder, stay on disk for Undo and go at a later start (<see cref="Sweep"/>).
/// </summary>
internal sealed class TaskFileStore(string folder, TimeProvider clock)
{
    public const string FolderName = "task-files";

    /// <summary>The biggest file kept: a log or a recording fits, a disk image doesn't.</summary>
    public const long MaxBytes = 100L * 1024 * 1024;

    /// <summary>The biggest picture sent to the page to show; a bigger one opens in its own app.</summary>
    public const long MaxShownBytes = 20L * 1024 * 1024;

    /// <summary>
    /// How long the folder of a task that's in no list stays: a closed terminal takes its tasks along, and brings them
    /// back when it's opened again.
    /// </summary>
    public static readonly TimeSpan GoneLife = TimeSpan.FromDays(90);

    /// <summary>In a folder whose task is in no list: since when. No file's name starts with a dot, so none is taken for it.</summary>
    private const string GoneMark = ".gone";

    private const int MaxNameChars = 80;
    private const int MaxIdChars = 64;
    private const int FirstCopy = 2;
    private const string NoName = "file";
    private const char Replacement = '-';

    /// <summary>What no name has, on any system: an agent's prompt quotes names, and a description writes them in brackets.</summary>
    private const string NotInNames = "[]\"'`$%<>:/\\|?*";

    public string Folder => folder;

    /// <summary>Copies a file to a task.</summary>
    /// <exception cref="InvalidDataException">A folder, or too big.</exception>
    public KeptTaskFile Keep(string task, string path)
    {
        if (Directory.Exists(path))
        {
            throw new InvalidDataException($"{Path.GetFileName(Path.TrimEndingDirectorySeparator(path))} is a folder: attach the files in it.");
        }
        var size = new FileInfo(path).Length;
        CheckSize(Path.GetFileName(path), size);
        var target = Reserve(task, Path.GetFileName(path));
        try
        {
            File.Copy(path, target, overwrite: true);
            // A read-only original (a checkout's, a share's) would make a copy that can't be deleted.
            File.SetAttributes(target, FileAttributes.Normal);
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            File.Delete(target);
            throw;
        }
        return new KeptTaskFile(Path.GetFileName(target), size);
    }

    /// <summary>Keeps content with no file of its own (a pasted picture, a terminal's output) with a task.</summary>
    /// <exception cref="InvalidDataException">Too big.</exception>
    public KeptTaskFile Write(string task, string name, byte[] content)
    {
        CheckSize(name, content.Length);
        var target = Reserve(task, name);
        File.WriteAllBytes(target, content);
        return new KeptTaskFile(Path.GetFileName(target), content.Length);
    }

    /// <summary>A task's file on disk; null when the names aren't ones this folder gives, or it isn't there.</summary>
    public string? PathOf(string task, string name)
    {
        if (!IsId(task) || name != CleanName(name))
        {
            return null;
        }
        var path = Path.Combine(folder, task, name);
        // Not a link, nor in one: it could lead outside the folder.
        return File.Exists(path) && new FileInfo(path).LinkTarget is null && new DirectoryInfo(Path.Combine(folder, task)).LinkTarget is null ? path : null;
    }

    /// <summary>A task's picture, and what it's served as; null when it isn't one the page can show.</summary>
    public (string Type, byte[] Content)? Picture(string task, string name) =>
        PathOf(task, name) is { } path && BackgroundPictures.Types.TryGetValue(Path.GetExtension(path), out var type) && new FileInfo(path).Length <= MaxShownBytes
            ? (type, File.ReadAllBytes(path))
            : null;

    /// <summary>
    /// Deletes what no task has any more, at a start: files taken off a task, and the folders of tasks in no list for
    /// <see cref="GoneLife"/>.
    /// </summary>
    /// <param name="kept">The names of each task's files, by the task's id.</param>
    public void Sweep(IReadOnlyDictionary<string, IReadOnlySet<string>> kept)
    {
        if (!Directory.Exists(folder))
        {
            return;
        }
        foreach (var task in new DirectoryInfo(folder).GetDirectories().Where(task => task.LinkTarget is null))
        {
            Storage.Try(() => SweepTask(task, kept.GetValueOrDefault(task.Name)));
        }
    }

    private void SweepTask(DirectoryInfo task, IReadOnlySet<string>? names)
    {
        var mark = new FileInfo(Path.Combine(task.FullName, GoneMark));
        if (names is null)
        {
            if (!mark.Exists)
            {
                File.WriteAllText(mark.FullName, string.Empty);
                File.SetLastWriteTimeUtc(mark.FullName, clock.GetUtcNow().UtcDateTime);
            }
            else if (clock.GetUtcNow().UtcDateTime - mark.LastWriteTimeUtc > GoneLife)
            {
                task.Delete(recursive: true);
            }
            return;
        }
        foreach (var file in task.GetFiles().Where(f => !names.Contains(f.Name)))
        {
            file.Delete();
        }
    }

    /// <summary>A name as a task keeps it: nothing that could reach outside its folder, or break a prompt or a description.</summary>
    internal static string CleanName(string name)
    {
        var clean = new StringBuilder(name.Length);
        foreach (var c in name)
        {
            clean.Append(char.IsControl(c) || NotInNames.Contains(c) ? Replacement : c);
        }
        var text = clean.ToString().Trim().TrimStart('.').TrimEnd('.', ' ');
        if (text.Length > MaxNameChars)
        {
            var extension = Path.GetExtension(text);
            extension = extension.Length < MaxNameChars / 2 ? extension : string.Empty;
            text = text[..(MaxNameChars - extension.Length)].TrimEnd('.', ' ') + extension;
        }
        return text.Length == 0 ? NoName : text;
    }

    /// <summary>An empty file in the task's folder under the name, or the first of name-2, name-3 that's free.</summary>
    private string Reserve(string task, string name)
    {
        if (!IsId(task))
        {
            throw new InvalidDataException("That isn’t a task.");
        }
        var home = Directory.CreateDirectory(Path.Combine(folder, task)).FullName;
        var clean = CleanName(name);
        var extension = Path.GetExtension(clean);
        var stem = clean[..(clean.Length - extension.Length)];
        for (var copy = 1; ; copy++)
        {
            var ending = copy < FirstCopy ? extension : $"{Replacement}{copy}{extension}";
            // The number has to fit in the longest name too.
            var path = Path.Combine(home, stem[..Math.Min(stem.Length, MaxNameChars - ending.Length)] + ending);
            try
            {
                // Made here and now, so two files attached at once never get the same name.
                using (new FileStream(path, FileMode.CreateNew))
                {
                    return path;
                }
            }
            catch (IOException) when (File.Exists(path))
            {
                continue; // taken
            }
        }
    }

    private static void CheckSize(string name, long size)
    {
        if (size > MaxBytes)
        {
            throw new InvalidDataException($"{name} is too big: up to {MaxBytes / (1024 * 1024)} MB.");
        }
    }

    private static bool IsId(string id) => id.Length is > 0 and <= MaxIdChars && id.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_');
}
