using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Teams;

/// <summary>The run's flow: the plan, tasks starting, turns ending, reviews, and what you do (approve, answer, land, close).</summary>
internal sealed partial class TeamEngine
{
    /// <summary>A plan is in: it waits for your OK, or starts when the team doesn't ask.</summary>
    private void AfterPlan(TeamRun run)
    {
        if (run.Todo is { } link)
        {
            todo.SetSteps(link.Task, run.Tasks);
        }
        if (run.Team.Asks.Plan)
        {
            Ask(run, InboxKinds.Plan, null, Find(run, TeamRoles.Orchestrator)?.Id ?? TeamParties.Termilly, $"The plan for {run.Name}: {run.Tasks.Count} tasks");
        }
        else
        {
            TaskFlow.ApprovePlan(run);
            StartReady(run);
        }
    }

    /// <summary>You approved the plan: tasks that wait on nothing start.</summary>
    public void ApprovePlan(string runId) => Change(runId, run =>
    {
        TaskFlow.ApprovePlan(run);
        if (run.Todo is { } link)
        {
            todo.InProgress(link.Task);
            todo.SetSteps(link.Task, run.Tasks);
        }
        Close(run, InboxKinds.Plan, null, "Approved");
        Say(run, TeamParties.You, Find(run, TeamRoles.Orchestrator)?.Id ?? TeamParties.Termilly, MessageKinds.Answer, "Plan approved");
        StartReady(run);
    });

    /// <summary>You asked for a change to the plan, or asked about it: it goes to the Orchestrator, which proposes again.</summary>
    public void AboutPlan(string runId, string text) => Change(runId, run =>
    {
        var orchestrator = Find(run, TeamRoles.Orchestrator) ?? throw new TeamRuleException("This team has no Orchestrator.");
        Close(run, InboxKinds.Plan, null, text);
        run.State = RunStates.Planning;
        Say(run, TeamParties.You, orchestrator.Id, MessageKinds.Note, text);
        Deliver(run, orchestrator, $"The user on your plan: {text} Answer them, or call propose_plan again with the changed plan.");
    });

    /// <summary>Starts every ready task there's a free slot for, each in a new worktree from the team branch.</summary>
    private void StartReady(TeamRun run)
    {
        if (run.State == RunStates.Running)
        {
            // Here too, not only after a landing: a task left waiting though what it waited on has landed starts.
            TaskFlow.ReadyNext(run);
        }
        foreach (var task in TeamScheduler.ToStart(run))
        {
            var role = task.Role == TeamRoles.Designer && Find(run, TeamRoles.Designer) is not null ? TeamRoles.Designer : TeamRoles.Builder;
            var member = run.Members.FirstOrDefault(m => m.Role == role && m.Task is null);
            if (member is null)
            {
                continue;
            }
            task.Branch ??= $"{run.TeamBranch}-{task.Number}";
            task.Folder ??= git.AddTaskWorktree(run.Folder, task.Branch, run.TeamBranch);
            TaskFlow.Start(task, member.Id);
            task.Reminded = false;
            member.Task = task.Number;
            Say(run, TeamParties.Termilly, member.Id, MessageKinds.Task, $"#{task.Number} {task.Title}");
            if (member.Pane is { } old)
            {
                terminals.Close(old); // a fresh session in the task's folder
                member.Pane = null;
            }
            member.Session = null;
            member.Cost = 0; // a fresh session's cost starts at nothing
            var brief = role == TeamRoles.Designer ? TeamBriefs.Designer(run, task) : TeamBriefs.Builder(run, task);
            Launch(run, member, task.Folder, brief, readOnly: false);
        }
    }

    /// <summary>A member's turn ended: lines waiting for it are typed, and a builder that didn't report hears it.</summary>
    private void TurnEnded(TeamRun run, RunMember member)
    {
        if (TypePending(run, member))
        {
            return;
        }
        if (member.Role is not (TeamRoles.Builder or TeamRoles.Designer) || member.Task is not { } number
            || run.Tasks.FirstOrDefault(t => t.Number == number) is not { State: TeamTaskStates.Working } task)
        {
            return;
        }
        if (!task.Reminded)
        {
            task.Reminded = true;
            TypeTo(member.Pane!, TeamBriefs.ReportPlease(task));
        }
        else if (run.Inbox.All(i => i.Kind != InboxKinds.NoReport || i.Task != number || i.Answer is not null))
        {
            Ask(run, InboxKinds.NoReport, number, member.Id, $"{member.Name} stopped on #{number} without a report");
        }
    }

    /// <summary>Types what waits for a member, all at once; false when nothing did.</summary>
    private bool TypePending(TeamRun run, RunMember member)
    {
        var lines = run.Pending.Where(p => p.Member == member.Id).Select(p => p.Text).ToList();
        if (lines.Count == 0 || member.Pane is null)
        {
            return false;
        }
        run.Pending.RemoveAll(p => p.Member == member.Id);
        TypeTo(member.Pane, string.Join(' ', lines));
        return true;
    }

    /// <summary>
    /// Gets a line to a member between its turns: typed now when it waits, kept for its turn's end while it works, and
    /// with its session resumed (or a new one started) when its terminal is closed.
    /// </summary>
    private void Deliver(TeamRun run, RunMember member, string text)
    {
        if (member.Pane is null && run.State == RunStates.Closed)
        {
            // Closed for now (a landing finished after it): nothing opens until Resume, which gives it this then.
            run.Pending.Add(new PendingLine(member.Id, text));
            return;
        }
        if (member.Pane is null)
        {
            var task = member.Task is { } n ? run.Tasks.FirstOrDefault(t => t.Number == n) : null;
            member.State = MemberStates.Starting;
            // With no session to resume, a new one needs its brief first.
            var prompt = member.Session is null ? $"{BriefFor(run, member, task)}\n\n{text}" : text;
            terminals.Open(new MemberLaunch(run.Id, member.Id, member.Name, member.Agent, member.Model, member.Role == TeamRoles.Reviewer, task?.Folder ?? run.Folder, Plain(prompt), member.Session, member.Shown));
            return;
        }
        if (member.State is MemberStates.Waiting)
        {
            TypeTo(member.Pane, text);
            member.QuietSince = null;
        }
        else
        {
            run.Pending.Add(new PendingLine(member.Id, text));
        }
    }

    /// <summary>What a member is told when it starts on what it has now.</summary>
    private static string BriefFor(TeamRun run, RunMember member, RunTask? task) => (member.Role, task) switch
    {
        (TeamRoles.Reviewer, { } t) => TeamBriefs.Reviewer(run, t),
        (TeamRoles.Designer, { } t) => TeamBriefs.Designer(run, t),
        (TeamRoles.Builder, { } t) => TeamBriefs.Builder(run, t),
        _ => TeamBriefs.Orchestrator(run),
    };

    /// <summary>The next task in review gets a fresh Reviewer in its folder, read-only; with no Reviewer it's approved.</summary>
    private void StartReview(TeamRun run)
    {
        var reviewer = Find(run, TeamRoles.Reviewer);
        if (reviewer is not null && reviewer.Task is not null)
        {
            return; // one review at a time; the next starts when this one ends
        }
        if (run.Tasks.Where(t => t.State == TeamTaskStates.InReview && !t.Reviewing && t.Role != TeamRoles.Designer).OrderBy(t => t.Number).FirstOrDefault() is not { } task)
        {
            return;
        }
        if (reviewer is null)
        {
            TaskFlow.Review(task, task.Commit!, approve: true, "");
            Approved(run, task);
            return;
        }
        task.Reviewing = true;
        reviewer.Task = task.Number;
        if (reviewer.Pane is { } old)
        {
            terminals.Close(old);
            reviewer.Pane = null;
        }
        reviewer.Session = null;
        reviewer.Cost = 0;
        Say(run, TeamParties.Termilly, reviewer.Id, MessageKinds.Review, $"Review #{task.Number}");
        Launch(run, reviewer, task.Folder ?? run.Folder, TeamBriefs.Reviewer(run, task), readOnly: true);
    }

    /// <summary>Approved: Land waits for you, or happens now when the team doesn't ask.</summary>
    private void Approved(TeamRun run, RunTask task)
    {
        if (run.Team.Asks.Land)
        {
            Ask(run, InboxKinds.Land, task.Number, Find(run, TeamRoles.Reviewer)?.Id ?? TeamParties.Termilly, $"#{task.Number} {task.Title} is approved. Land it?");
        }
        else if (!IsStuck(run))
        {
            _ = LandAsync(run.Id, task.Number);
        }
    }

    /// <summary>You pressed Land: the task is merged into the team branch and the check runs; it lands, or goes back to its builder.</summary>
    public async Task LandAsync(string runId, int number)
    {
        string landing = "", commit = "", check = "", message = "";
        Change(runId, run =>
        {
            var task = TaskOf(run, number);
            RefuseWhileStuck(run);
            TaskFlow.Land(task);
            Close(run, InboxKinds.Land, number, "Land");
            landing = run.LandingFolder;
            commit = task.Commit!; // what was reviewed, not what the branch has now
            check = run.Check;
            message = $"Team {run.Name}: #{task.Number} {task.Title}";
        });
        // One landing at a time in a run: a failed check undoes its own merge, never another's.
        var gate = _landings.GetOrAdd(runId, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync().ConfigureAwait(false);
        try
        {
            if (TurnedBack(runId, number))
            {
                return;
            }
            LandOutcome outcome;
            try
            {
                outcome = await git.LandAsync(landing, commit, message, check).ConfigureAwait(false);
            }
            catch (Exception e) when (e is IOException or ProcessTimeoutException or ProgramMissingException or InvalidOperationException)
            {
                outcome = new LandOutcome(false, $"Landing failed: {e.Message}", Stuck: true);
            }
            // Saved before the next landing may start.
            Change(runId, run => AfterLanding(run, TaskOf(run, number), outcome));
        }
        finally
        {
            gate.Release();
        }
    }

    /// <summary>A landing that waited behind one that got stuck doesn't go on top of it: it's approved again, true.</summary>
    private bool TurnedBack(string runId, int number)
    {
        var stuck = false;
        Change(runId, run =>
        {
            stuck = IsStuck(run);
            if (stuck)
            {
                var task = TaskOf(run, number);
                TaskFlow.Unland(task);
                if (run.Team.Asks.Land)
                {
                    Approved(run, task); // its Land card back; without one, Go on lands it
                }
            }
        });
        return stuck;
    }

    /// <summary>Whether a failed landing left the team branch for you to fix.</summary>
    private static bool IsStuck(TeamRun run) => run.Inbox.Any(i => i.Kind == InboxKinds.Stuck && i.Answer is null);

    private static void RefuseWhileStuck(TeamRun run)
    {
        if (IsStuck(run))
        {
            throw new TeamRuleException("The team branch needs fixing first: fix it, then Go on.");
        }
    }

    /// <summary>
    /// Nothing more lands until the team branch is put right: the run pauses, and it's on you. Closed for now
    /// meanwhile, it stays closed and is paused when it's resumed.
    /// </summary>
    private void PauseStuck(TeamRun run, RunTask task, string why)
    {
        if (run.State == RunStates.Closed)
        {
            run.ClosedFrom = RunStates.Paused;
        }
        else
        {
            run.State = RunStates.Paused;
        }
        Ask(run, InboxKinds.Stuck, task.Number, TeamParties.Termilly, $"#{task.Number} didn't land, and the team branch couldn't be put back ({why}). Fix it in {run.LandingFolder}, then Go on.");
    }

    /// <summary>A Reviewer with nothing to review has its terminal closed: it sits in a task's folder, which is about to go.</summary>
    private void CloseDoneReviewers(TeamRun run)
    {
        foreach (var reviewer in run.Members.Where(m => m.Role == TeamRoles.Reviewer && m.Task is null && m.Pane is not null))
        {
            terminals.Close(reviewer.Pane!);
            reviewer.Pane = null;
            reviewer.State = MemberStates.Off;
        }
    }

    /// <summary>
    /// A landed task's folder goes. One that can't be removed (on Windows, while a terminal that sat in it is still
    /// closing) is left behind: the task has landed all the same, and the run goes on.
    /// </summary>
    private void RemoveFolder(TeamRun run, string folder)
    {
        try
        {
            git.RemoveWorktree(run.Folder, folder);
        }
        catch (Exception e) when (e is IOException or ProcessTimeoutException or InvalidOperationException)
        {
        }
    }

    private void AfterLanding(TeamRun run, RunTask task, LandOutcome outcome)
    {
        TaskFlow.Landed(task, outcome.Ok, outcome.Why);
        if (outcome.Stuck)
        {
            PauseStuck(run, task, outcome.Why);
        }
        var builder = run.Members.FirstOrDefault(m => m.Task == task.Number && m.Role != TeamRoles.Reviewer);
        if (!outcome.Ok)
        {
            Say(run, TeamParties.Termilly, builder?.Id ?? TeamParties.You, MessageKinds.SendBack, $"#{task.Number}: {outcome.Why}");
            if (builder is not null)
            {
                TaskFlow.Start(task, builder.Id);
                Deliver(run, builder, TeamBriefs.SentBack(task));
            }
            return;
        }
        Say(run, TeamParties.You, builder?.Id ?? TeamParties.Termilly, MessageKinds.Landed, $"#{task.Number} landed");
        if (builder is not null)
        {
            builder.Task = null;
            if (builder.Pane is { } pane)
            {
                terminals.Close(pane);
                builder.Pane = null;
            }
            builder.State = MemberStates.Off;
        }
        CloseDoneReviewers(run);
        if (task.Folder is { } folder)
        {
            RemoveFolder(run, folder);
        }
        if (run.Todo is { } link)
        {
            // All the steps written again, this one ticked: one the To do list missed (not saved yet then) comes back.
            todo.SetSteps(link.Task, run.Tasks);
        }
        TaskFlow.ReadyNext(run);
        StartReady(run);
        if (run.Tasks.All(t => t.State == TeamTaskStates.Landed) && Find(run, TeamRoles.Orchestrator) is { } orchestrator)
        {
            Deliver(run, orchestrator, "Every task has landed. Check the goal is met, then call looks_done.");
        }
        else if (run.Tasks.All(t => t.State == TeamTaskStates.Landed))
        {
            LooksDone(run, "Every task has landed.");
        }
    }

    /// <summary>The goal looks met: you close it, or it closes when the team doesn't ask.</summary>
    private void LooksDone(TeamRun run, string summary)
    {
        if (run.Team.Asks.Goal)
        {
            Ask(run, InboxKinds.Goal, null, Find(run, TeamRoles.Orchestrator)?.Id ?? TeamParties.Termilly, summary);
        }
        else
        {
            Finish(run);
        }
    }

    /// <summary>A failed task, tried again.</summary>
    public void Retry(string runId, int number) => Change(runId, run =>
    {
        TaskFlow.Retry(TaskOf(run, number));
        Close(run, InboxKinds.Failed, number, RetryAnswer);
        StartReady(run);
    });

    /// <summary>How a failed task's card reads once you tried it again.</summary>
    private const string RetryAnswer = "Retry";

    /// <summary>A task failed: its open questions and reminders go, and you can Retry it (what waits on it waits until then).</summary>
    private void Failed(TeamRun run, RunTask task, RunMember? builder)
    {
        foreach (var item in run.Inbox.Where(i => i.Task == task.Number && i.Answer is null && i.Kind is InboxKinds.Question or InboxKinds.NoReport))
        {
            item.Answer = "The task failed";
        }
        if (builder is not null)
        {
            run.Pending.RemoveAll(p => p.Member == builder.Id);
        }
        Ask(run, InboxKinds.Failed, task.Number, builder?.Id ?? TeamParties.Termilly, $"#{task.Number} {task.Title} failed: {task.Summary}");
    }

    private static RunTask TaskOf(TeamRun run, int number) =>
        run.Tasks.FirstOrDefault(t => t.Number == number) ?? throw new TeamRuleException($"There's no task #{number}.");

    /// <summary>Something for you: in the run, the notification center and on the phone.</summary>
    private InboxItem Ask(TeamRun run, string kind, int? task, string from, string text, IReadOnlyList<string>? choices = null, string? recommended = null, bool forYou = true)
    {
        var item = new InboxItem { Id = NewId(), Kind = kind, Task = task, From = from, Text = text, Choices = choices ?? [], Recommended = recommended, At = clock.GetUtcNow(), ForYou = forYou };
        run.Inbox.Add(item);
        if (forYou)
        {
            view.NeedsYou(run, item);
        }
        return item;
    }

    /// <summary>Answers what's open of a kind (for a task), so it shows as done everywhere.</summary>
    private static void Close(TeamRun run, string kind, int? task, string answer)
    {
        foreach (var item in run.Inbox.Where(i => i.Kind == kind && i.Task == task && i.Answer is null))
        {
            item.Answer = answer;
        }
    }
}
