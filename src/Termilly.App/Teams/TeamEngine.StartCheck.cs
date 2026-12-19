using System.Collections.Concurrent;
using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Teams;

/// <summary>
/// The check, run once before any task: on the team branch as it starts, so a branch that already fails it is told apart
/// from a task that breaks it. No task starts until it passed, or you said what to do about it.
/// </summary>
internal sealed partial class TeamEngine
{
    /// <summary>How long a check stopped with its run gets to end, so its folder can go.</summary>
    private static readonly TimeSpan StopTime = TimeSpan.FromSeconds(10);
    private const string FixTitle = "Make the check pass";
    /// <summary>How the question reads once you had the check run again.</summary>
    private const string CheckedAgain = "Checked again";

    /// <summary>A check under way on a run's starting branch, and what stops it.</summary>
    private sealed record CheckUnderWay(Task<string?> Work, CancellationTokenSource Stop);

    /// <summary>The checks under way, by run.</summary>
    private readonly ConcurrentDictionary<string, CheckUnderWay> _startChecks = new();

    /// <summary>Runs it, unless it runs already (Resume after Close for now) or has its result. The run is saved by now.</summary>
    private void RunStartCheck(TeamRun run)
    {
        if (run.StartCheck is not { State: StartCheckStates.Running } || _startChecks.ContainsKey(run.Id))
        {
            return;
        }
        var stop = new CancellationTokenSource();
        var underWay = new CheckUnderWay(git.CheckStartAsync(run.LandingFolder, run.Check, stop.Token), stop);
        _startChecks[run.Id] = underWay;
        _ = StartCheckedAsync(run.Id, underWay);
    }

    private async Task StartCheckedAsync(string runId, CheckUnderWay underWay)
    {
        try
        {
            var said = await underWay.Work.ConfigureAwait(false);
            lock (_lock)
            {
                if (!_startChecks.TryRemove(new(runId, underWay)))
                {
                    return; // stopped just as it ended
                }
                Change(runId, run =>
                {
                    (run.StartCheck!.State, run.StartCheck.Said) = (said is null ? StartCheckStates.Passed : StartCheckStates.Failed, said ?? "");
                    StartHeld(run);
                });
            }
        }
        catch (Exception e) when (e is OperationCanceledException or TeamRuleException or IOException)
        {
            // Stopped with its run, or the run can't be written now: the next change writes it.
        }
        finally
        {
            underWay.Stop.Dispose();
        }
    }

    /// <summary>The tasks that waited for the check start. Nobody is there to hear that they couldn't, so the run pauses and asks you.</summary>
    private void StartHeld(TeamRun run)
    {
        try
        {
            StartReady(run);
        }
        catch (Exception e) when (e is IOException or TeamRuleException or ProcessTimeoutException or UnauthorizedAccessException)
        {
            run.State = RunStates.Paused;
            Ask(run, InboxKinds.Stuck, null, TeamParties.Termilly, $"The first task couldn't start: {e.Message} Put it right, then Go on.");
        }
    }

    /// <summary>The run goes: its check ends first, as it works in the folder that's removed.</summary>
    private void StopStartCheck(TeamRun run)
    {
        if (!_startChecks.TryRemove(run.Id, out var underWay))
        {
            return;
        }
        underWay.Stop.Cancel();
        // Only the check itself is waited for: what follows it needs the lock held here. How it ended (done, failed or
        // stopped) doesn't matter, so its continuation is waited on, which never throws; no timer outlives it (CA2027).
        underWay.Work.ContinueWith(static _ => { }, CancellationToken.None, TaskContinuationOptions.None, TaskScheduler.Default).Wait(StopTime);
    }

    /// <summary>Check again, after you put something right: only while what to do about it isn't decided.</summary>
    public void CheckAgain(string runId) => Change(runId, run =>
    {
        if (run.StartCheck is not { State: StartCheckStates.Failed, Choice: null } start)
        {
            throw new TeamRuleException("There's no failed check to run again.");
        }
        (start.State, start.Said) = (StartCheckStates.Running, "");
        Close(run, InboxKinds.Check, null, CheckedAgain);
        RunStartCheck(run);
    });

    /// <summary>Whether tasks wait for the check on the starting branch; a failed one asks you, once.</summary>
    private bool HeldByStartCheck(TeamRun run)
    {
        if (run.StartCheck is not { } start || start.State == StartCheckStates.Passed || start.Choice is not null)
        {
            return false;
        }
        if (start.State == StartCheckStates.Failed && !run.Inbox.Any(i => i.Kind == InboxKinds.Check && i.Answer is null))
        {
            Ask(run, InboxKinds.Check, null, TeamParties.Termilly, $"The check already fails on {run.BaseBranch}, before the team changed anything.", CheckChoices.All, CheckChoices.FixFirst);
        }
        return true;
    }

    /// <summary>What you said to do about a check that already fails: a task that fixes it goes first, or the run has no check.</summary>
    private void DecideCheck(TeamRun run, string choice)
    {
        if (!CheckChoices.All.Contains(choice))
        {
            throw new TeamRuleException($"Answer with one of: {string.Join(", ", CheckChoices.All)}.");
        }
        if (run.StartCheck is not { State: StartCheckStates.Failed, Choice: null } start)
        {
            return;
        }
        start.Choice = choice;
        var after = "The run goes on without it.";
        if (choice == CheckChoices.FixFirst)
        {
            var fix = FixTask(run, start);
            TaskFlow.PutFirst(run, fix);
            after = $"#{fix.Number} fixes it first.";
        }
        else
        {
            run.Check = "";
        }
        Say(run, TeamParties.Termilly, NoteTo(run), MessageKinds.Note, $"The check already failed on {run.BaseBranch}. {after}");
    }

    /// <summary>Its number is the next free one: the plan's tasks name each other by theirs.</summary>
    private static RunTask FixTask(TeamRun run, RunStartCheck start) => new()
    {
        Number = run.Tasks.Max(t => t.Number) + 1,
        Title = FixTitle,
        Details = $"The check `{run.Check}` already failed on {run.BaseBranch} before the team changed anything. Find out why and fix the cause; don't switch off or weaken what it checks. Its output ended with:\n{start.Said}",
        DoneWhen = $"`{run.Check}` passes.",
        Who = Find(run, TeamRoles.Builder) is null ? run.Members.FirstOrDefault(m => m is { Specialist: true, Role: TeamRoles.Builder })?.Name : null,
    };

    /// <summary>Whether the check passed on the team branch before the task that fails it now.</summary>
    private static bool PassedBefore(TeamRun run) => run.StartCheck?.State == StartCheckStates.Passed || run.Accepted.Count > 0;
}
