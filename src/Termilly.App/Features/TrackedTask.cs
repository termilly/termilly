using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>An agent's background command as it's followed (BackgroundTasks, under its lock).</summary>
internal sealed class TrackedTask(string agent, string useId, string session, string taskId, string? command, string? description, DateTimeOffset started)
{
    /// <summary>How long a task shows it's stopping before Stop comes back, when no end has shown up.</summary>
    private static readonly TimeSpan StopWait = TimeSpan.FromSeconds(10);
    /// <summary>How long a task says Stop found nothing to end.</summary>
    private static readonly TimeSpan StopFailedFor = TimeSpan.FromSeconds(5);

    public string Agent { get; } = agent;
    public string UseId { get; } = useId;
    public string Session { get; } = session;
    public string TaskId { get; } = taskId;
    public string? Command { get; } = command;
    public string? Description { get; } = description;
    public DateTimeOffset Started { get; } = started;
    public TaskReading? Reading { get; set; }
    public DateTimeOffset? Ended { get; set; }
    /// <summary>When its own hook said it ended (a Codex command's, late), its exit then still to be read.</summary>
    public DateTimeOffset? Reported { get; set; }
    /// <summary>Since when its output file is waited for: its start, or for one taken back after a restart, then.</summary>
    public DateTimeOffset Followed { get; set; } = started;
    /// <summary>When Stop was clicked, while its end hasn't shown up (for <see cref="StopWait"/> at most).</summary>
    public DateTimeOffset? StopAsked { get; set; }
    /// <summary>When Stop found nothing to end (said for <see cref="StopFailedFor"/>).</summary>
    public DateTimeOffset? StopFailed { get; set; }

    public TaskView View() => new(UseId, Command, Description, Started.ToUnixTimeMilliseconds(),
        Reading?.ExitCode is { } code ? (code == 0 ? TaskStates.Done : TaskStates.Failed) : TaskStates.Running,
        Reading?.ExitCode, Reading?.LastLine, Reading?.Path, Ended?.ToUnixTimeMilliseconds(),
        Stopping: Ended is null && StopAsked is not null, StopFailed: Ended is null && StopFailed is not null);

    /// <summary>A stop that took too long gives Stop back, and "couldn't stop" goes after a while: whether either did.</summary>
    public bool StopExpired(DateTimeOffset now)
    {
        var expired = false;
        if (now - StopAsked > StopWait)
        {
            (StopAsked, expired) = (null, true);
        }
        if (now - StopFailed > StopFailedFor)
        {
            (StopFailed, expired) = (null, true);
        }
        return expired;
    }

    public SavedTask Saved(string pane) => new(pane, Agent, UseId, Session, TaskId, Command, Description,
        Started.ToUnixTimeMilliseconds(), Reported?.ToUnixTimeMilliseconds());

    /// <summary>A saved task, followed again from <paramref name="now"/>.</summary>
    public static TrackedTask From(SavedTask saved, DateTimeOffset now) => new(saved.Agent, saved.UseId, saved.Session, saved.TaskId,
        saved.Command, saved.Description, DateTimeOffset.FromUnixTimeMilliseconds(saved.Started))
    {
        Reported = saved.Reported is { } reported ? DateTimeOffset.FromUnixTimeMilliseconds(reported) : null,
        Followed = now,
    };
}
