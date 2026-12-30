using System.Collections.Frozen;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Platform;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// Scripts from an agent's reply the user runs (js/coderun.js), each as a file its shell reads. In Termilly's own data, not
/// the shared temporary folder: another user could change one there before it runs. Kept a day. And code the user saves
/// (js/codemenu.js), where they say.
/// </summary>
internal sealed class ScriptFiles(PageChannel page, IFileDialogs dialogs, string folder) : IMessageHandler
{
    private const string FolderName = "scripts";
    private static readonly TimeSpan Life = TimeSpan.FromDays(1);
    /// <summary>How many hex digits of the script's hash name it: enough that two never meet.</summary>
    private const int NameDigits = 16;

    /// <summary>What a shell's file ends in, by the page's name for the shell (js/codeblocks.js SCRIPT_KIND).</summary>
    private static readonly FrozenDictionary<string, string> Extensions = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["powershell"] = ".ps1",
        ["posix"] = ".sh",
        [Cmd] = ".cmd",
    }.ToFrozenDictionary(StringComparer.Ordinal);
    private const string Cmd = "cmd";

    public ScriptFiles(PageChannel page, IFileDialogs dialogs) : this(page, dialogs, Path.Combine(AppPaths.DataDirectory, FolderName))
    {
    }

    public void Register(MessageRouter router)
    {
        router.On<FromPage.ScriptKeep>(Keep);
        router.On<FromPage.ScriptSave>(SaveAsync);
    }

    internal async Task SaveAsync(FromPage.ScriptSave message)
    {
        var file = await dialogs.PickCodeToSaveAsync(message.Name, message.Folder).ConfigureAwait(false);
        try
        {
            if (file is not null)
            {
                AppPaths.WriteAtomically(file, message.Text);
            }
            page.Post(new ToPage.ScriptKept(message.RequestId, file));
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            page.Post(new ToPage.ScriptKept(message.RequestId, null, e.Message));
        }
    }

    internal void Keep(FromPage.ScriptKeep message)
    {
        if (!Extensions.TryGetValue(message.Shell, out var extension))
        {
            page.Post(new ToPage.ScriptKept(message.RequestId, null, "That shell isn’t known."));
            return;
        }
        try
        {
            Sweep();
            page.Post(new ToPage.ScriptKept(message.RequestId, Write(message.Text, message.Shell, extension)));
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            page.Post(new ToPage.ScriptKept(message.RequestId, null, e.Message));
        }
    }

    private string Write(string text, string shell, string extension)
    {
        // cmd looks for its labels by whole lines, which end in both characters there.
        // Only these two: other characters that part lines stay the script's text, inside a comment or a string.
        var lines = text.Replace("\r\n", "\n", StringComparison.Ordinal) + "\n";
        if (shell == Cmd)
        {
            lines = lines.Replace("\n", "\r\n", StringComparison.Ordinal);
        }
        var contents = Encoding.UTF8.GetBytes(lines);
        Directory.CreateDirectory(folder);
        var file = Path.Combine(folder, Convert.ToHexStringLower(SHA256.HashData(contents))[..NameDigits] + extension);
        AppPaths.WriteAtomically(file, contents);
        return file;
    }

    /// <summary>Deletes the scripts written a day ago or more.</summary>
    private void Sweep()
    {
        var kept = new DirectoryInfo(folder);
        if (!kept.Exists)
        {
            return;
        }
        foreach (var old in kept.GetFiles().Where(f => Extensions.Values.Contains(f.Extension) && f.LastWriteTimeUtc < DateTime.UtcNow - Life))
        {
            old.Delete();
        }
    }
}
