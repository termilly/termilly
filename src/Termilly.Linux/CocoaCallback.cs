namespace Termilly.Linux;

/// <summary>
/// Runs what a method Cocoa calls does: no error may get out into Cocoa, which would end the app. Nothing here calls
/// Cocoa, so it's tested on every system.
/// </summary>
internal static class CocoaCallback
{
    /// <summary>What <paramref name="answer"/> returns, or <paramref name="otherwise"/> when it fails.</summary>
    /// <param name="log">Writes the error down, if it can.</param>
    public static T Answer<T>(Func<T> answer, T otherwise, Action<Exception> log)
    {
        try
        {
            return answer();
        }
        catch (Exception e)
        {
            TryLog(e, log);
            return otherwise;
        }
    }

    private static void TryLog(Exception error, Action<Exception> log)
    {
        try
        {
            log(error);
        }
        catch (Exception)
        {
            // Finding the log or the error's own text can fail too: the app running on matters more than the note.
        }
    }
}
