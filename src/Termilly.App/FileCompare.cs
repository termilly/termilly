using System.IO;

namespace Termilly.Desktop;

/// <summary>Whether files hold the same bytes, for telling a copy from someone's work. One for a run of comparisons: they share its buffers.</summary>
internal sealed class FileCompare
{
    /// <summary>How much of two files is compared at a time.</summary>
    private const int Chunk = 64 * 1024;
    private readonly byte[] _one = new byte[Chunk];
    private readonly byte[] _other = new byte[Chunk];

    public static bool IsLink(string path) => File.GetAttributes(path).HasFlag(FileAttributes.ReparsePoint);

    /// <summary>
    /// Whether a file holds the same bytes as the other, both plain files; a link, a folder, or one missing or unreadable
    /// counts as different (so it's kept).
    /// </summary>
    public bool Same(string one, string other) => WhenSame(one, other, FileShare.Read, () => { });

    /// <summary>
    /// Deletes a file that is the same as the other, and says whether it did. It is held open from the comparison on, so
    /// nobody writes to it in between; one somebody has open for writing stays.
    /// </summary>
    public bool DeleteIfSame(string copy, string original) => WhenSame(copy, original, FileShare.Read | FileShare.Delete, () => File.Delete(copy));

    private bool WhenSame(string one, string other, FileShare share, Action then)
    {
        try
        {
            if (IsLink(one) || IsLink(other) || !File.Exists(one))
            {
                return false;
            }
            using var a = new FileStream(one, FileMode.Open, FileAccess.Read, share);
            using var b = File.OpenRead(other);
            if (a.Length != b.Length || !SameBytes(a, b))
            {
                return false;
            }
            then();
            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    private bool SameBytes(FileStream a, FileStream b)
    {
        int read;
        while ((read = a.ReadAtLeast(_one, Chunk, throwOnEndOfStream: false)) > 0)
        {
            if (b.ReadAtLeast(_other, read, throwOnEndOfStream: false) != read || !_one.AsSpan(0, read).SequenceEqual(_other.AsSpan(0, read)))
            {
                return false;
            }
        }
        return true;
    }
}
