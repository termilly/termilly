using System.Globalization;
using System.Text;

namespace Termilly.Desktop.Teams;

/// <summary>
/// What each member is told when it starts: its role, the goal, its task, and the team tools it reports with. The
/// rules that must hold are enforced by Termilly (TaskFlow, TeamEngine); these only explain them. A member whose
/// instructions you wrote gets them in place of our default sentences, which are otherwise part of the text.
/// </summary>
internal static class TeamBriefs
{
    private const string Tools = "Termilly's team tools (MCP server \"termilly\")";

    /// <summary>
    /// What a member is told when it starts on what it has now: the team's house rules, its instructions (yours, or our
    /// default once it's newer than the one today's sentences hold), then Termilly's part.
    /// </summary>
    public static string For(TeamDefaults defaults, TeamRun run, RunMember member, RunTask? task)
    {
        var own = run.Team.Members.FirstOrDefault(s => member.Specialist ? s.Specialist?.Name == member.Name : s.Specialist is null && s.Role == member.Role)?.Instructions;
        if (!member.Specialist && string.IsNullOrWhiteSpace(own))
        {
            var ours = defaults.Latest(member.Role);
            own = ours.Version > TeamDefaults.InBriefVersion ? ours.Text : null;
        }
        var termilly = Part(member.Role, run, task, edited: own is not null, member.Specialist ? member.Name : null);
        return string.Join(Environment.NewLine, new[] { run.Team.HouseRules, own, termilly }.Where(part => !string.IsNullOrWhiteSpace(part)));
    }

    /// <summary>
    /// Termilly's part of a role's brief as the instructions editor shows it, read only: the same text a member with
    /// your instructions gets, with words in place of what differs from run to run. Lines a brief has only sometimes
    /// (details, answers, what came back) are all there.
    /// </summary>
    public static string TermillyPart(string role)
    {
        var run = new TeamRun
        {
            Team = new TeamDefinition("", "the team's name",
                [new(TeamRoles.Builder, "", "", "", Specialist: new("each specialist's name", "when to give it a task"))], new TeamAsks(), 0, 0, 0),
            Goal = "the run's goal",
            Folder = "the run's folder",
            PlanQuestions = [new PlanQuestion("each question on the plan?", [], "") { Answer = "your answer" }],
        };
        var task = new RunTask
        {
            Title = "the task",
            Details = "the task's details",
            DoneWhen = "how it's checked",
            Branch = "the branch",
            Commit = "the commit",
            Summary = "the builder's summary",
            Findings = "the review's findings",
            Answers = ["each question asked on the task, with its answer"],
        };
        // A task's number is an int, so the one no task has is put into words afterwards.
        return Part(role, run, task, edited: true).Replace($"#{task.Number}", "#N", StringComparison.Ordinal);
    }

    private static string Part(string role, TeamRun run, RunTask? task, bool edited, string? specialist = null) => (role, task) switch
    {
        (TeamRoles.Reviewer, { } t) => Reviewer(run, t, edited, specialist),
        (TeamRoles.Designer, { } t) => Designer(run, t, edited),
        (TeamRoles.Builder, { } t) => Builder(run, t, edited, specialist),
        _ => Orchestrator(run, edited),
    };

    public static string Orchestrator(TeamRun run, bool edited = false)
    {
        var b = new StringBuilder();
        b.AppendLine(CultureInfo.InvariantCulture, $"You are the Orchestrator of a Termilly agent team (\"{run.Team.Name}\"). Goal: {run.Goal}");
        b.AppendLine(CultureInfo.InvariantCulture, $"You work in {run.Folder}. You plan and answer questions; you don't change code yourself.");
        b.AppendLine("1. First, before you read any code, call summarize_goal: what the team builds, in one short line (140 characters at most). The user reads it while you plan.");
        var plan = edited ? "Call propose_plan with the tasks" : "Read the code you need, then call propose_plan with small tasks";
        b.AppendLine(CultureInfo.InvariantCulture, $"2. {plan} (title, details, done_when: how the Reviewer will know it's done, files: the files it should change, after: the task numbers that must be accepted first, design: true for a task that needs mock-ups first), a note on how you'd do it (the whole approach), short: the same in two sentences (300 characters at most), which the user reads first, left_out: what you leave out on purpose, and questions: what you need the user to decide first, with choices and your recommendation. The user reads all of it before approving. Each task is built by one builder in its own worktree and reviewed before the user accepts it into the team branch.");
        AppendSpecialists(b, run);
        b.AppendLine("3. Termilly starts each task when what it waits on is accepted. It tells you about reports, questions and reviews between your turns: read_board shows everything.");
        b.AppendLine("4. A builder's question comes to you first: answer it with answer_builder when the goal, the plan or earlier answers settle it; otherwise pass_to_you with the choices and your recommendation.");
        b.AppendLine("5. When every task is accepted, check the goal is met and call looks_done: the result in a line or two, met true or false, a plain sentence per task saying what it does now, and what you noticed but left out. The user reads it and finishes the run.");
        var wait = edited ? "Wait for Termilly's messages." : "Keep your turns short and wait for Termilly's messages.";
        b.Append(CultureInfo.InvariantCulture, $"Use only {Tools} to plan and report. {wait}");
        return b.ToString();
    }

    /// <summary>The team's specialists, with when, and which can be given a task; nothing for a team without any.</summary>
    private static void AppendSpecialists(StringBuilder b, TeamRun run)
    {
        var specialists = run.Team.Members.Where(m => m.Specialist is not null).ToList();
        if (specialists.Count == 0)
        {
            return;
        }
        b.AppendLine("This team has specialists. To give one a task, set that task's who to its name in propose_plan; leave who out for a Builder.");
        if (specialists.Any(m => m.Role == TeamRoles.Reviewer))
        {
            b.AppendLine("A task for a specialist that reviews is a review of another task: its after names exactly one earlier task that gets built (not a design, not another review), and its details say what to look for. It builds nothing, and that task is approved only once this specialist approved it too.");
        }
        foreach (var member in specialists)
        {
            var specialist = member.Specialist!;
            var name = member.Role == TeamRoles.Reviewer ? $"{specialist.Name} (reviews)" : specialist.Name;
            b.AppendLine(string.IsNullOrWhiteSpace(specialist.When) ? $"- {name}" : $"- {name}: {specialist.When.Trim()}");
        }
    }

    /// <summary>A question's choices for the Orchestrator to read, the recommended one marked; empty when there are none.</summary>
    public static string ChoicesLine(IReadOnlyList<string> choices, string? recommended) =>
        choices.Count == 0 ? "" : $" Choices: {string.Join("; ", choices.Select(c => c == recommended ? $"{c} (recommended)" : c))}.";

    /// <summary>The plan's questions with your answers, one after another ("Question? Answer."); empty when none was answered.</summary>
    public static string PlanAnswers(TeamRun run) =>
        string.Join(" ", run.PlanQuestions.Where(q => q.Answer is { Length: > 0 }).Select(q => $"{q.Question} {q.Answer}."));

    /// <summary>What the approved plan says for a task besides its details: how it's checked, and your answers.</summary>
    private static void AppendPlanned(StringBuilder b, TeamRun run, RunTask task)
    {
        if (task.DoneWhen.Length > 0)
        {
            b.AppendLine(CultureInfo.InvariantCulture, $"Done when: {task.DoneWhen}");
        }
        if (PlanAnswers(run) is { Length: > 0 } answered)
        {
            b.AppendLine(CultureInfo.InvariantCulture, $"The user's answers on the plan: {answered}");
        }
    }

    /// <summary>How a member that changes files keeps clear of permission prompts: one nobody answers holds the whole run.</summary>
    private const string Commands =
        "Nobody may be there to allow a command. Change files with your own edit tools (Edit and Write, or apply_patch), never with a script inside a shell command. "
        + "Run one simple command at a time. Don't clean up temporary files outside this folder. "
        + "Give a command that can hang a time limit. "
        + "Don't send a refused command again: go on without it, and say so in your report.";

    public static string Builder(TeamRun run, RunTask task, bool edited = false, string? specialist = null)
    {
        var b = new StringBuilder();
        b.AppendLine(CultureInfo.InvariantCulture, $"You are {(specialist is null ? "a builder" : $"the {specialist}")} in a Termilly agent team (\"{run.Team.Name}\"). The team's goal: {run.Goal}");
        b.AppendLine(CultureInfo.InvariantCulture, $"Your task, #{task.Number}: {task.Title}");
        if (task.Details.Length > 0)
        {
            b.AppendLine(task.Details);
        }
        AppendPlanned(b, run, task);
        AppendHistory(b, task);
        b.AppendLine(CultureInfo.InvariantCulture, $"You work in this folder, a worktree on branch {task.Branch}. {(edited ? "Commit your work." : "Change only what the task needs, with tests, and commit your work.")}");
        b.AppendLine(Commands);
        AppendFileLimit(b, run, specialist);
        b.AppendLine("When it's done, call report_task with state done, the commit hash and a summary: what you changed, in a sentence or two the user reads before accepting it. A Reviewer then checks that commit.");
        b.AppendLine("If you can't go on without a decision, call report_task with state blocked, your question, the answers you'd offer as choices (each a whole sentence the user can pick without the question's text, not a letter) and the one you recommend, then wait: the answer is typed here.");
        b.Append(CultureInfo.InvariantCulture, $"If it can't be done, report_task with state failed and why. Report with {Tools}; don't merge or push.");
        return b.ToString();
    }

    private static void AppendFileLimit(StringBuilder b, TeamRun run, string? specialist)
    {
        var limit = FileLimit.For(run, specialist);
        if (!limit.AllowsAny)
        {
            b.AppendLine(CultureInfo.InvariantCulture, $"You may change only these files: {limit} (paths from the repository's top; * stays within a folder, ** crosses folders). Termilly checks every file your commits change when you report done.");
        }
    }

    public static string Reviewer(TeamRun run, RunTask task, bool edited = false, string? specialist = null)
    {
        var b = new StringBuilder();
        b.AppendLine(CultureInfo.InvariantCulture, $"You are the {specialist ?? "Reviewer"} in a Termilly agent team (\"{run.Team.Name}\"). The team's goal: {run.Goal}");
        b.AppendLine(CultureInfo.InvariantCulture, $"Review task #{task.Number}, \"{task.Title}\", at commit {task.Commit} on branch {task.Branch} (this folder). Its builder says: {task.Summary}");
        if (task.Details.Length > 0)
        {
            b.AppendLine(CultureInfo.InvariantCulture, $"What it had to do: {task.Details}");
        }
        AppendPlanned(b, run, task);
        var rows = TaskFlow.ReviewsOf(run, task).ToList();
        foreach (var row in rows.Where(r => r.Who == specialist))
        {
            if (row.Details.Length > 0)
            {
                b.AppendLine(CultureInfo.InvariantCulture, $"What you review it for: {row.Details}");
            }
            if (row.DoneWhen.Length > 0)
            {
                b.AppendLine(CultureInfo.InvariantCulture, $"Your review is done when: {row.DoneWhen}");
            }
        }
        if (!string.IsNullOrWhiteSpace(task.Findings))
        {
            // With specialists on it, the notes may be another's.
            var whose = rows.Count == 0 ? "Your last review found the following" : "Earlier reviews of it found the following";
            b.AppendLine(CultureInfo.InvariantCulture, $"{whose}; check each one is fixed: {task.Findings}");
        }
        if (task.Whole)
        {
            b.AppendLine(CultureInfo.InvariantCulture, $"You review the whole change, every task of the team together: git diff {run.BaseBranch}...HEAD.");
        }
        b.AppendLine(edited ? "Change nothing." : "Read the change (git diff against the branch it started from, git log) and run its tests if you can. Change nothing.");
        b.Append(CultureInfo.InvariantCulture, $"Then call review_task with the commit, approve or send_back, and your findings (what must change, in short lines). Use {Tools}.");
        return b.ToString();
    }

    public static string Designer(TeamRun run, RunTask task, bool edited = false)
    {
        var b = new StringBuilder();
        b.AppendLine(CultureInfo.InvariantCulture, $"You are the Designer in a Termilly agent team (\"{run.Team.Name}\"). The team's goal: {run.Goal}");
        b.AppendLine(CultureInfo.InvariantCulture, $"Design task #{task.Number}: {task.Title}");
        if (task.Details.Length > 0)
        {
            b.AppendLine(task.Details);
        }
        AppendPlanned(b, run, task);
        AppendHistory(b, task);
        b.AppendLine(FormattableString.Invariant(edited
            ? (FormattableString)$"You work in this folder, a worktree on branch {task.Branch}. Commit your mock-ups, and report_task with state done, the commit, and a summary naming the files."
            : $"Make three different mock-ups as HTML files in this folder (a worktree on branch {task.Branch}), commit them, and report_task with state done, the commit, and a summary naming the three files."));
        b.AppendLine(Commands);
        b.Append(CultureInfo.InvariantCulture, $"The user picks one; the builders follow it. Report with {Tools}.");
        return b.ToString();
    }

    /// <summary>What a member starts on when its brief is too long for a command line: where to read it.</summary>
    public static string ReadBrief(RunMember member) =>
        $"You are {(member is { Role: TeamRoles.Builder, Specialist: false } ? "a builder" : $"the {member.Name}")} in a Termilly agent team{(member.Task is { } n ? $", on task #{n}" : "")}. "
        + $"Before anything else, call read_brief ({Tools}): it says what to do now. Read every part of it, then follow it.";

    /// <summary>Typed into a builder's terminal when its task comes back from review or landing.</summary>
    public static string SentBack(RunTask task) =>
        $"Task #{task.Number} came back: {task.Findings} Fix it, commit, and report_task done with the new commit.";

    /// <summary>Typed into a builder's terminal when its question is answered.</summary>
    public static string Answered(RunTask task, string answer) => $"Answer to your question on #{task.Number}: {answer}";

    /// <summary>Typed into a builder whose turn ended on its task with no report.</summary>
    public static string ReportPlease(RunTask task) =>
        $"Termilly: task #{task.Number} has no report yet. If it's done, commit and call report_task (done, commit, summary); if you're stuck, report_task blocked with your question.";

    /// <summary>Typed into a builder that has waited long on its background command.</summary>
    public static string StillRuns(int task, string minutes) =>
        $"Termilly: you've waited {minutes} minutes for a background command on task #{task}. Look at what it does. If it hangs or only waits its turn, stop it and go on without it, and say so in your report; if it's getting somewhere, wait on.";

    /// <summary>What a member resumes on once its agent's usage limit is back.</summary>
    public const string LimitIsBack = "Termilly: your usage limit is back. Carry on where you stopped; read_board shows where things are.";

    /// <summary>Typed into a quiet Orchestrator that has something waiting for it.</summary>
    public const string Reminder = "Termilly: something waits for you. Call read_board.";

    private static void AppendHistory(StringBuilder b, RunTask task)
    {
        if (task.Answers.Count > 0)
        {
            b.AppendLine("Questions asked on this task, and their answers:");
            foreach (var line in task.Answers)
            {
                b.AppendLine(line);
            }
        }
        if (!string.IsNullOrWhiteSpace(task.Findings))
        {
            b.AppendLine(CultureInfo.InvariantCulture, $"It came back before with: {task.Findings}");
        }
    }
}
