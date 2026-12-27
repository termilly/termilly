using System.IO;
using System.Security.Cryptography;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// Pictures saved as files so an agent can take them by their path: an image from Clipboard, or one pasted into an
/// agent whose prompt goes to another. Kept a week: an agent has read them by then.
/// </summary>
internal sealed class PastedPictures(string folder)
{
    private const string FolderName = "Termilly clips";
    private static readonly TimeSpan Life = TimeSpan.FromDays(7);
    /// <summary>How many hex digits of the content's hash name a picture: enough that two never meet.</summary>
    private const int NameDigits = 16;

    /// <summary>One written at a time: the same picture pasted twice goes to the same file.</summary>
    private readonly Lock _writing = new();

    public PastedPictures() : this(Path.Combine(Path.GetTempPath(), FolderName))
    {
    }

    /// <summary>Saves a picture under a name of its content, and gives its path.</summary>
    /// <exception cref="InvalidDataException">Not a picture agents take, or too big.</exception>
    public string Save(byte[] picture, string mediaType)
    {
        if (BackgroundPictures.Types.FirstOrDefault(t => t.Value == mediaType).Key is not { } extension)
        {
            throw new InvalidDataException("That isn’t a picture an agent can read: PNG, JPEG, WebP, GIF or BMP.");
        }
        if (picture.LongLength is 0 or > BackgroundPictures.MaxBytes)
        {
            throw new InvalidDataException($"A picture can be up to {BackgroundPictures.MaxBytes / (1024 * 1024)} MB.");
        }
        return Write(Convert.ToHexStringLower(SHA256.HashData(picture))[..NameDigits] + extension, picture);
    }

    /// <summary>Writes a picture under a name, and gives its path.</summary>
    public string Write(string name, byte[] picture)
    {
        Directory.CreateDirectory(folder);
        var file = Path.Combine(folder, name);
        lock (_writing)
        {
            AppPaths.WriteAtomically(file, picture);
        }
        return file;
    }

    /// <summary>Deletes the pictures saved a week ago or more.</summary>
    public void Sweep()
    {
        var saved = new DirectoryInfo(folder);
        if (!saved.Exists)
        {
            return;
        }
        foreach (var old in saved.GetFiles().Where(f => BackgroundPictures.Types.ContainsKey(f.Extension) && f.LastWriteTimeUtc < DateTime.UtcNow - Life))
        {
            old.Delete();
        }
    }
}
