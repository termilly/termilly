using System.IO;

namespace Termilly.Desktop;

/// <summary>How paths compare here: case aside on Windows, as its file system does.</summary>
internal static class FilePaths
{
    public static readonly StringComparer Comparer = OperatingSystem.IsWindows() ? StringComparer.OrdinalIgnoreCase : StringComparer.Ordinal;
}

/// <summary>Which files are background tasks' output: the only files the page may have followed (TaskOutputFeed).</summary>
internal interface ITaskFiles
{
    /// <summary>Whether this is where an agent's background task writes its output.</summary>
    bool Knows(string path);
}

/// <summary>A followed output file: how long it is, and its bytes from a place in it.</summary>
internal interface IOutputFiles
{
    /// <summary>Its length, or null when it can't be read (gone, or locked).</summary>
    long? Length(string path);

    /// <summary>Up to <paramref name="count"/> bytes from <paramref name="offset"/>, or null when it can't be read.</summary>
    byte[]? Read(string path, long offset, int count);
}

/// <summary>Output files on disk, read while their task still writes them.</summary>
internal sealed class OutputFiles : IOutputFiles
{
    public long? Length(string path)
    {
        try
        {
            return new FileInfo(path) is { Exists: true } file ? file.Length : null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    public byte[]? Read(string path, long offset, int count)
    {
        try
        {
            using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            file.Seek(offset, SeekOrigin.Begin);
            var bytes = new byte[count];
            var read = file.ReadAtLeast(bytes, count, throwOnEndOfStream: false);
            return read == count ? bytes : bytes[..read];
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }
}
