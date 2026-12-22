using System.Globalization;
using System.Text;

namespace Termilly.Desktop.Teams;

/// <summary>A task in a proposed plan.</summary>
/// <param name="DoneWhen">How the Reviewer will know it's done.</param>
/// <param name="Files">The files it expects to change.</param>
internal sealed record PlannedTask(string Title, string Details, IReadOnlyList<int> After, bool Design, string DoneWhen = "", IReadOnlyList<string>? Files = null, string Who = "");

/// <summary>What a plan says besides its tasks and approach: what it leaves out, and what it asks you first.</summary>
/// <param name="Short">The approach in two sentences.</param>
internal sealed record PlanExtras(IReadOnlyList<string> LeftOut, IReadOnlyList<PlanQuestion> Questions, string Short = "")
{
    public static readonly PlanExtras None = new([], []);
}

/// <summary>
/// What members call (Termilly's team tools) and what you answer. Each call is checked against the caller's role and
/// task here, not trusted from the agent.
/// </summary>
internal sealed partial class TeamEngine
{
    /// <summary>How many of the latest messages the board shows.</summary>
    private const int BoardMessages = 8;
    /// <summary>The goal in one line, at most: it's centred on the planning page.</summary>
    private const int GoalLineLength = 140;
    /// <summary>The approach in two sentences, at most.</summary>
    private const int PlanShortLength = 300;

    /// <summary>The words report_task takes for a task's outcome.</summary>
    public static class Outcomes
    {
        public const string Done = "done";
        public const string Blocked = "blocked";
        public const string Failed = "failed";
    }

    /// <summary>What the team is doing, as the caller should see it: the goal, every task, its own task, what waits.</summary>
    public string Board(string pane) => AsMember(pane, null, (run, member) =>
    {
        var b = new StringBuilder();
        b.AppendLine(CultureInfo.InvariantCulture, $"Team \"{run.Team.Name}\", run \"{run.Name}\" ({run.State}). Goal: {run.Goal}");
        b.AppendLine(CultureInfo.InvariantCulture, $"You are {member.Name} ({member.Role}){(member.Task is { } n ? $", on task #{n}" : "")}.");
        foreach (var task in run.Tasks)
        {
            var after = task.After.Count > 0 ? $" after {string.Join(", ", task.After.Select(a => $"#{a}"))}" : "";
            b.AppendLine(CultureInfo.InvariantCulture, $"#{task.Number} {task.Title} [{task.State}]{after}{(task.Commit is { } c ? $" at {c}" : "")}");
        }
        foreach (var item in run.Inbox.Where(i => i.Answer is null))
        {
            b.AppendLine(CultureInfo.InvariantCulture, $"Open: {item.Kind}{(item.Task is { } t ? $" #{t}" : "")}: {item.Text}{(item.ForYou ? " (with the user)" : " (for you)")}");
        }
        foreach (var message in run.Messages.TakeLast(BoardMessages))
        {
            b.AppendLine(CultureInfo.InvariantCulture, $"{message.From} to {message.To}: {message.Text}");
        }
        return b.ToString().TrimEnd();
    });

    /// <summary>The goal in one line, before the Orchestrator reads any code: you read it while it plans, and over the plan.</summary>
    public string SummarizeGoal(string pane, string line) => AsMember(pane, TeamRoles.Orchestrator, (run, _) =>
    {
        if (run.State is not (RunStates.Planning or RunStates.PlanReady))
        {
            throw new TeamRuleException("The plan is already approved.");
        }
        var said = Shortened(line, GoalLineLength);
        run.GoalLine = said.Length > 0 ? said : throw new TeamRuleException("Say the goal in one line.");
        return "The user reads it now. Read the code you need, then call propose_plan.";
    });

    /// <summary>A text on one line, cut after a whole word when it's longer than its place on the page has room for.</summary>
    private static string Shortened(string text, int longest)
    {
        var line = string.Join(' ', text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        if (line.Length <= longest)
        {
            return line;
        }
        var space = line.LastIndexOf(' ', longest - 1);
        return line[..(space > 0 ? space : longest - 1)].TrimEnd('.', ',', ';', ':') + "…";
    }

    /// <summary>The Orchestrator's plan: it replaces any plan not started yet, and waits for your OK.</summary>
    public string ProposePlan(string pane, IReadOnlyList<PlannedTask> tasks, string note, PlanExtras? extras = null) => AsMember(pane, TeamRoles.Orchestrator, (run, member) =>
    {
        if (run.State is not (RunStates.Planning or RunStates.PlanReady))
        {
            throw new TeamRuleException("The plan is already approved; tell the user what should change instead.");
        }
        if (tasks.Count == 0)
        {
            throw new TeamRuleException("A plan needs at least one task.");
        }
        var who = tasks.Select(t => SpecialistFor(run, t)).ToList(); // refused before the old plan is cleared
        var roles = RolesOf(run, tasks, who);
        var numbers = Enumerable.Range(1, tasks.Count).ToHashSet();
        run.Tasks.Clear();
        for (var i = 0; i < tasks.Count; i++)
        {
            var t = tasks[i];
            var after = t.After.Where(a => numbers.Contains(a) && a < i + 1).Distinct().ToList();
            run.Tasks.Add(new RunTask { Number = i + 1, Title = t.Title.Trim(), Details = t.Details.Trim(), DoneWhen = t.DoneWhen.Trim(), Files = t.Files ?? [], After = after, Role = roles[i], Who = who[i] });
        }
        AddStandingReviews(run);
        run.PlanNote = note.Trim();
        run.PlanShort = Shortened((extras ?? PlanExtras.None).Short, PlanShortLength);
        run.PlanLeftOut = (extras ?? PlanExtras.None).LeftOut;
        run.PlanQuestions = [.. (extras ?? PlanExtras.None).Questions.Select(q => q with { Answer = null })];
        run.PlanShared = PlanOverlaps.Find(run);
        run.State = RunStates.PlanReady;
        Close(run, InboxKinds.Plan, null, "Replaced");
        Say(run, member.Id, TeamParties.You, MessageKinds.Report, $"Plan: {tasks.Count} tasks");
        AfterPlan(run);
        return run.Team.Asks.Plan ? "The plan is with the user. Wait: Termilly tells you when it's approved or what they ask." : "The plan started.";
    });

    /// <summary>Each planned task's role. A review of anything but one earlier task that gets built is refused.</summary>
    private static List<string> RolesOf(TeamRun run, IReadOnlyList<PlannedTask> tasks, List<string?> who)
    {
        var roles = new List<string>();
        for (var i = 0; i < tasks.Count; i++)
        {
            if (!run.Members.Any(m => m.Specialist && m.Role == TeamRoles.Reviewer && m.Name == who[i]))
            {
                roles.Add(tasks[i].Design ? TeamRoles.Designer : TeamRoles.Builder);
                continue;
            }
            var after = tasks[i].After.Distinct().ToList();
            var why = after is not [var number] ? "name exactly one task in its after"
                : number < 1 || number > i ? $"#{number} isn't an earlier task"
                : roles[number - 1] == TeamRoles.Designer ? $"#{number} is a design, which you pick yourself"
                : roles[number - 1] == TeamRoles.Reviewer ? $"#{number} is a review itself"
                : null;
            if (why is not null)
            {
                throw new TeamRuleException($"\"{tasks[i].Title}\" is a review by {who[i]}, of one earlier task that gets built: {why}.");
            }
            roles.Add(TeamRoles.Reviewer);
        }
        return roles;
    }

    /// <summary>The specialist a planned task is given to, by its own name; null: a Builder, or the Designer.</summary>
    private static string? SpecialistFor(TeamRun run, PlannedTask task)
    {
        var who = task.Who.Trim();
        if (who.Length > 0 && task.Design)
        {
            throw new TeamRuleException($"\"{task.Title}\" is a design task, which the Designer does: leave who out.");
        }
        if (who.Length == 0 || string.Equals(who, TeamRoles.Builder, StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }
        var specialists = run.Members.Where(m => m.Specialist).Select(m => m.Name).ToList();
        return specialists.FirstOrDefault(n => string.Equals(n, who, StringComparison.OrdinalIgnoreCase))
            ?? throw new TeamRuleException($"\"{who}\" can't be given a task. who is one of: {string.Join(", ", [TeamRoles.NameOf(TeamRoles.Builder), .. specialists])}.");
    }

    /// <summary>
    /// A builder's report on its task: done (to review), blocked (a question, with the answers it offers and the one it
    /// recommends), or failed.
    /// </summary>
    public string Report(string pane, string outcome, string commit, string summary, string question, IReadOnlyList<string>? choices = null, string recommended = "") => AsMember(pane, null, (run, member) =>
    {
        var task = OwnTask(run, member);
        var orchestrator = Find(run, TeamRoles.Orchestrator);
        switch (outcome)
        {
            case Outcomes.Done:
                // The commit as git names it on this task's branch: a branch name or a commit elsewhere isn't one.
                var resolved = task.Folder is { } folder && commit.Trim().Length > 0 ? git.CommitOnBranch(folder, task.Branch ?? "", commit.Trim()) : null;
                var reported = resolved ?? throw new TeamRuleException($"\"{commit}\" isn't a commit on your branch {task.Branch}: commit your work, then report its hash.");
                if (task.State == TeamTaskStates.Working && RefusedReport(run, member, task, reported) is { } refused)
                {
                    return refused;
                }
                TaskFlow.Done(task, reported, summary);
                task.BuiltBy = member.Name;
                Close(run, InboxKinds.NoReport, task.Number, HasReported);
                Say(run, member.Id, orchestrator?.Id ?? TeamParties.Termilly, MessageKinds.Report, $"#{task.Number} done, {task.Commit}");
                if (task.Role == TeamRoles.Designer)
                {
                    Ask(run, InboxKinds.Design, task.Number, member.Id, $"Mock-ups for #{task.Number}: {summary}");
                    return "The user picks one of your mock-ups. Wait.";
                }
                StartReview(run);
                return "A Reviewer checks that commit now. Wait: what they find is typed here.";
            case Outcomes.Blocked:
                if (string.IsNullOrWhiteSpace(question))
                {
                    throw new TeamRuleException("A blocked report needs your question.");
                }
                TaskFlow.Block(task, question);
                Close(run, InboxKinds.NoReport, task.Number, HasReported);
                Say(run, member.Id, orchestrator?.Id ?? TeamParties.You, MessageKinds.Question, $"#{task.Number}: {question}");
                var offered = Offered(choices, recommended);
                Ask(run, InboxKinds.Question, task.Number, member.Id, question, offered.Choices, offered.Recommended, forYou: orchestrator is null);
                if (orchestrator is not null)
                {
                    Deliver(run, orchestrator, $"{member.Name} asks on #{task.Number}: {question}{TeamBriefs.ChoicesLine(offered.Choices, offered.Recommended)} Answer with answer_builder, or pass_to_you.");
                }
                return "Your question is asked. Wait: the answer is typed here.";
            case Outcomes.Failed:
                TaskFlow.Fail(task, summary);
                member.Task = null;
                Say(run, member.Id, orchestrator?.Id ?? TeamParties.You, MessageKinds.Report, $"#{task.Number} failed: {summary}");
                Failed(run, task, member);
                StartReady(run);
                return "Reported. Your part is over.";
            default:
                throw new TeamRuleException("state is done, blocked or failed.");
        }
    });

    /// <summary>The Orchestrator answers a builder's question.</summary>
    public string AnswerBuilder(string pane, int number, string answer) => AsMember(pane, TeamRoles.Orchestrator, (run, member) =>
    {
        AnswerQuestion(run, TaskOf(run, number), answer, member.Id);
        return $"Your answer is typed into #{number}'s builder.";
    });

    /// <summary>The Orchestrator passes a builder's question to you, with choices and its recommendation.</summary>
    public string PassToYou(string pane, int number, string question, IReadOnlyList<string> choices, string recommended) => AsMember(pane, TeamRoles.Orchestrator, (run, member) =>
    {
        var open = run.Inbox.LastOrDefault(i => i.Kind == InboxKinds.Question && i.Task == number && i.Answer is null)
            ?? throw new TeamRuleException($"#{number} has no open question.");
        open.Answer = "Passed on";
        // Passed on without choices of its own, the builder's stay (you'd have only the question otherwise), with the
        // Orchestrator's recommendation when it gives one.
        var offered = choices.Count > 0 ? Offered(choices, recommended) : Offered(open.Choices, recommended.Length > 0 ? recommended : open.Recommended ?? "");
        Ask(run, InboxKinds.Question, number, member.Id, question.Length > 0 ? question : open.Text, offered.Choices, offered.Recommended);
        Say(run, member.Id, TeamParties.You, MessageKinds.Question, $"#{number}: {question}");
        return "It's with the user; their answer goes straight to the builder.";
    });

    /// <summary>A note to another member, typed into its terminal when its turn ends.</summary>
    public string Post(string pane, string to, string text) => AsMember(pane, null, (run, member) =>
    {
        var target = run.Members.FirstOrDefault(m => string.Equals(m.Id, to, StringComparison.OrdinalIgnoreCase) || string.Equals(m.Name, to, StringComparison.OrdinalIgnoreCase))
            ?? throw new TeamRuleException($"There's no member \"{to}\". Members: {string.Join(", ", run.Members.Select(m => m.Name))}.");
        Say(run, member.Id, target.Id, MessageKinds.Note, text);
        Deliver(run, target, $"{member.Name} says: {text}");
        return IsIdleSpecialist(target) ? $"{target.Name} gets it when it starts on a task." : $"Sent to {target.Name}.";
    });

    /// <summary>The Orchestrator sums the run up: whether the goal is met, a sentence per task, what it noticed.</summary>
    public string Done(string pane, string summary, bool met = true, IReadOnlyList<TaskNote>? tasks = null, IReadOnlyList<string>? noticed = null) =>
        AsMember(pane, TeamRoles.Orchestrator, (run, member) =>
    {
        if (run.Tasks.Any(t => t.State != TeamTaskStates.Landed))
        {
            throw new TeamRuleException("Not every task is accepted yet.");
        }
        Say(run, member.Id, TeamParties.You, MessageKinds.Report, summary);
        LooksDone(run, new LooksDoneSaid(summary, met, tasks ?? [], noticed ?? []));
        return "The user reads the summary and finishes the run.";
    });

    /// <summary>The teams there are, for an agent asked to use one.</summary>
    public string TeamList() => string.Join('\n', teams.All().Select(t =>
        $"{t.Name} (id {t.Id}): {string.Join(", ", t.Members.Select(m => $"{m.Specialist?.Name ?? TeamRoles.NameOf(m.Role)} on {m.Agent}"))}"));

    /// <summary>
    /// An agent asked to have a team do something: a run on the goal in its folder, belonging to a new To do task in the
    /// asking terminal's list. The user still approves the plan.
    /// </summary>
    public string StartFromAgent(string pane, string team, string goal, string folder, IReadOnlyList<string?>? files = null, string check = "")
    {
        var found = teams.All().FirstOrDefault(t => string.Equals(t.Id, team, StringComparison.OrdinalIgnoreCase) || string.Equals(t.Name, team, StringComparison.OrdinalIgnoreCase))
            ?? throw new TeamRuleException($"There's no team \"{team}\". Teams: {string.Join(", ", teams.All().Select(t => t.Name))}.");
        if (goal.Length == 0 || folder.Length == 0)
        {
            throw new TeamRuleException("Give the goal, and the folder (a git repository) the team works in.");
        }
        var run = Start(new RunStart(found.Id, goal, folder, "", check, Show: false, null, AskPlan: true, Files: files));
        // Its To do task only once it started: a refused start leaves none behind.
        if (pane.Length > 0)
        {
            var task = todo.Add(pane, NameOf(goal), goal);
            Change(run.Id, r =>
            {
                r.Todo = new RunTodo(task, pane);
                todo.InProgress(task);
                todo.SetSteps(task, r.Tasks);
            });
        }
        return $"Started {found.Name} on \"{run.Name}\" in {run.Folder}. The plan waits for the user's OK on the run's page in Termilly.";
    }

    /// <summary>Your answer to something waiting on you (a question, a design pick, a builder that stopped without a report).</summary>
    public void Answer(string runId, string itemId, string answer) => Change(runId, run =>
    {
        var item = run.Inbox.FirstOrDefault(i => i.Id == itemId && i.Answer is null) ?? throw new TeamRuleException("That's already answered.");
        switch (item.Kind)
        {
            case InboxKinds.Question when item.Task is { } number:
                AnswerQuestion(run, TaskOf(run, number), answer, TeamParties.You);
                break;
            case InboxKinds.Design when item.Task is { } number:
                item.Answer = answer;
                PickDesign(run, TaskOf(run, number), answer);
                break;
            case InboxKinds.Check:
                DecideCheck(run, answer);
                item.Answer = answer;
                StartReady(run);
                break;
            case InboxKinds.NoReport when item.Task is { } number:
                item.Answer = answer;
                if (run.Members.FirstOrDefault(m => m.Task == number && m.Role != TeamRoles.Reviewer) is { } builder)
                {
                    TaskOf(run, number).Reminded = false;
                    Deliver(run, builder, answer.Length > 0 ? answer : TeamBriefs.ReportPlease(TaskOf(run, number)));
                }
                break;
            default:
                item.Answer = answer;
                break;
        }
    });

    /// <summary>The answers a question offers, and the recommended one when it's one of them.</summary>
    private sealed record OfferedAnswers(IReadOnlyList<string> Choices, string? Recommended);

    /// <summary>The choices given, blank ones left out; a recommendation that isn't one of them is dropped.</summary>
    private static OfferedAnswers Offered(IReadOnlyList<string>? choices, string recommended)
    {
        IReadOnlyList<string> kept = [.. (choices ?? []).Select(c => c.Trim()).Where(c => c.Length > 0)];
        var trimmed = recommended.Trim();
        return new OfferedAnswers(kept, kept.Contains(trimmed) ? trimmed : null);
    }

    private void AnswerQuestion(TeamRun run, RunTask task, string answer, string by)
    {
        TaskFlow.Answer(task, answer);
        Close(run, InboxKinds.Question, task.Number, answer);
        var builder = run.Members.FirstOrDefault(m => m.Task == task.Number && m.Role != TeamRoles.Reviewer);
        Say(run, by, builder?.Id ?? TeamParties.Termilly, MessageKinds.Answer, $"#{task.Number}: {answer}");
        if (builder is not null)
        {
            Deliver(run, builder, TeamBriefs.Answered(task, answer));
        }
    }

    /// <summary>Your pick of the Designer's mock-ups: the design task lands, and the tasks after it are told the pick.</summary>
    private void PickDesign(TeamRun run, RunTask task, string pick)
    {
        TaskFlow.Review(run, task, task.Commit!, approve: true, "");
        foreach (var next in run.Tasks.Where(t => t.After.Contains(task.Number)))
        {
            next.Answers.Add($"Design picked for #{task.Number}: {pick}");
        }
        Say(run, TeamParties.You, run.Members.FirstOrDefault(m => m.Task == task.Number)?.Id ?? TeamParties.Termilly, MessageKinds.Answer, $"#{task.Number}: {pick}");
        if (!IsStuck(run))
        {
            _ = LandAsync(run.Id, task.Number); // the mock-ups go into the team branch, so the builders after it have them
        }
    }

    /// <summary>The caller's task, refused when it has none.</summary>
    private static RunTask OwnTask(TeamRun run, RunMember member) =>
        member.Task is { } n && run.Tasks.FirstOrDefault(t => t.Number == n) is { } task ? task : throw new TeamRuleException("You have no task now.");

    /// <summary>Runs a member's call: refused for a terminal that's no team member, or the wrong role.</summary>
    private T AsMember<T>(string pane, string? role, Func<TeamRun, RunMember, T> call)
    {
        lock (_lock)
        {
            foreach (var run in runs.All())
            {
                if (run.Members.FirstOrDefault(m => m.Pane == pane) is not { } member)
                {
                    continue;
                }
                if (role is not null && member.Role != role)
                {
                    throw new TeamRuleException($"Only the {TeamRoles.NameOf(role)} does that.");
                }
                var result = call(run, member);
                Save(run);
                return result;
            }
        }
        throw new TeamRuleException("This terminal isn't a member of a running team.");
    }
}
