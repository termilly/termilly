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
    /// <param name="answers">Your answers to the plan's questions, in order; one left empty takes the Orchestrator's suggestion.</param>
    /// <param name="plan">The plan you read (its item): one replaced meanwhile isn't approved.</param>
    public void ApprovePlan(string runId, IReadOnlyList<string>? answers = null, string? plan = null) => Change(runId, run =>
    {
        if (plan is not null && !run.Inbox.Any(i => i.Id == plan && i.Kind == InboxKinds.Plan && i.Answer is null))
        {
            throw new TeamRuleException("The Orchestrator changed the plan meanwhile: read the new one.");
        }
        TaskFlow.ApprovePlan(run);
        AnswerPlan(run, answers ?? []);
        if (run.Todo is { } link)
        {
            todo.InProgress(link.Task);
            todo.SetSteps(link.Task, run.Tasks);
        }
        Close(run, InboxKinds.Plan, null, "Approved");
        var orchestrator = Find(run, TeamRoles.Orchestrator);
        var answered = TeamBriefs.PlanAnswers(run);
        Say(run, TeamParties.You, orchestrator?.Id ?? TeamParties.Termilly, MessageKinds.Answer, answered.Length > 0 ? $"Plan approved. {answered}" : "Plan approved");
        if (orchestrator is not null && answered.Length > 0)
        {
            Deliver(run, orchestrator, $"The user approved the plan and answered your questions: {answered}");
        }
        StartReady(run);
    });

    private static void AnswerPlan(TeamRun run, IReadOnlyList<string> answers)
    {
        for (var i = 0; i < run.PlanQuestions.Count; i++)
        {
            var given = i < answers.Count ? answers[i].Trim() : "";
            var question = run.PlanQuestions[i];
            question.Answer = given.Length > 0 ? given : question.Recommended.Length > 0 ? question.Recommended : null;
        }
    }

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

    /// <summary>
    /// A member's turn ended: lines waiting for it are typed, and a builder that didn't report hears it, unless a
    /// background command it started still runs (it's woken when that ends).
    /// </summary>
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
        if (background.Runs(member.Pane!, member.Session))
        {
            (member.WaitsOnBackground, member.BackgroundEnded) = (true, null);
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

    /// <summary>
    /// A member whose turn ended while a background command ran is woken when it ends; one still quiet
    /// <see cref="WakeAfterBackground"/> after it ended has stopped after all, and its turn's end counts now.
    /// </summary>
    private void WokenAfterBackground(TeamRun run, DateTimeOffset now)
    {
        foreach (var member in run.Members.Where(m => m is { WaitsOnBackground: true, State: MemberStates.Waiting, Pane: not null }))
        {
            if (background.Runs(member.Pane!, member.Session))
            {
                member.BackgroundEnded = null;
                continue;
            }
            member.BackgroundEnded ??= now;
            if (now - member.BackgroundEnded >= WakeAfterBackground)
            {
                member.StopWaitingOnBackground();
                TurnEnded(run, member);
            }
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
        if (run.State == RunStates.Finished)
        {
            return; // its members are gone for good
        }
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
            Ask(run, InboxKinds.Land, task.Number, Find(run, TeamRoles.Reviewer)?.Id ?? TeamParties.Termilly, $"#{task.Number} {task.Title} is approved. Accept it into the team branch?");
        }
        else if (!IsStuck(run))
        {
            _ = LandAsync(run.Id, task.Number);
        }
    }

    /// <summary>
    /// Every task is accepted and the goal looks met: the summary is kept with Termilly's numbers, and you finish the
    /// run from it; or it closes when the team doesn't ask.
    /// </summary>
    private void LooksDone(TeamRun run, LooksDoneSaid said)
    {
        run.Summary = Summary(run, said);
        if (run.Team.Asks.Goal)
        {
            Ask(run, InboxKinds.Goal, null, Find(run, TeamRoles.Orchestrator)?.Id ?? TeamParties.Termilly, said.Text);
        }
        else
        {
            Finish(run);
        }
    }

    /// <summary>The summary: what was said, with Termilly's own numbers and whether it merges into your branch.</summary>
    private RunSummary Summary(TeamRun run, LooksDoneSaid said) =>
        new(said.Met, said.Text, said.Tasks, said.Noticed, Try(() => finish.Changes(run.LandingFolder, run.BaseBranch, run.TeamBranch)),
            Try(() => finish.CanMerge(run.Folder, run.BaseBranch, run.TeamBranch)), clock.GetUtcNow());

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
