namespace Termilly.Desktop.Features;

/// <summary>Where an agent keeps its sessions, for the compact view: files for some, a database for others.</summary>
internal interface ICompactSource
{
    /// <summary>The session, or null while there's nothing of it yet (a new one, before its first prompt).</summary>
    ICompactSession? Open(string session);

    /// <summary>The pictures of one prompt of a session, by its line's key; null when they can't be had.</summary>
    Task<IReadOnlyList<SessionPicture?>?> PicturesAsync(string session, string key) => Task.FromResult<IReadOnlyList<SessionPicture?>?>(null);
}

/// <summary>One session, read again and again as it grows; disposed once no view follows it (a connection it holds ends).</summary>
internal interface ICompactSession : IDisposable
{
    /// <summary>Adds to the log what came since the last call.</summary>
    void Read(CompactLog log);
}

/// <summary>An agent that writes each session to a file of its own, a JSON object a line.</summary>
/// <param name="find">A session's file, or null while it isn't written.</param>
/// <param name="reader">What reads its lines, a new one for each session.</param>
/// <param name="pictures">What finds a prompt's pictures in it, by its line's key.</param>
internal sealed class CompactFileSource(Func<string, string?> find, Func<ICompactReader> reader, Func<string, IPictureSearch>? pictures = null) : ICompactSource
{
    /// <summary>A line longer than this (a huge tool result) is passed over; its tool keeps "running".</summary>
    private const int MaxLine = 16 << 20;

    public ICompactSession? Open(string session) => find(session) is { } path ? new CompactFile(new TranscriptTail(path, MaxLine), reader()) : null;

    public Task<IReadOnlyList<SessionPicture?>?> PicturesAsync(string session, string key) => Task.Run(() =>
    {
        if (pictures is null || find(session) is not { } path)
        {
            return null;
        }
        var search = pictures(key);
        ReadAll(path, search);
        if (search.ReadsAgain)
        {
            ReadAll(path, search);
        }
        return search.Found;
    });

    private static void ReadAll(string path, IPictureSearch search) => new TranscriptTail(path, MaxLine).Read(line =>
    {
        search.Read(line);
        return false;
    });

    private sealed class CompactFile(TranscriptTail tail, ICompactReader reader) : ICompactSession
    {
        public void Read(CompactLog log)
        {
            tail.Read(line =>
            {
                reader.Read(line, log);
                return true;
            });
            reader.Settle(log);
        }

        public void Dispose()
        {
            // a file is opened only while it's read
        }
    }
}
