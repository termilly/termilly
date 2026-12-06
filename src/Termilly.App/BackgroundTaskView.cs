namespace Termilly.Desktop;

/// <summary>A background task's state: running, or ended with its exit code (0: done, else failed).</summary>
internal static class TaskStates
{
    public const string Running = "running";
    public const string Done = "done";
    public const string Failed = "failed";
}

/// <summary>
/// How a background task's output reaches its preview (Features/TaskOutputFeed.cs, js/taskfeed.js): its end first, and
/// earlier parts as they're asked for, so a log of any size can be read from its first line without all of it in memory.
/// </summary>
internal static class TaskOutputLimits
{
    /// <summary>
    /// The most the preview holds at once: the host sends at most these bytes of a file's end, the page keeps at most
    /// these characters, dropping the far side of what it shows. Big enough for a long day's dev server log.
    /// </summary>
    public const int KeptOutput = 16_777_216;
    /// <summary>The most one message carries: a long end goes in pieces, so no one message is huge.</summary>
    public const int PieceBytes = 1_048_576;
    /// <summary>How much earlier output one ask for it brings.</summary>
    public const int EarlierBytes = 4_194_304;
}

/// <summary>
/// A background task as the page shows it: what it runs and why, when it started, its state, its output's last line,
/// its output file and, once ended, when (Unix milliseconds). Stopping: Stop was clicked and its end hasn't shown yet;
/// StopFailed: Stop just found nothing to end. Both while it runs.
/// </summary>
internal sealed record TaskView(
    string Id, string? Command, string? Description, long StartedAt, string State, int? ExitCode, string? LastLine, string? OutputFile, long? EndedAt,
    bool Stopping = false, bool StopFailed = false);
