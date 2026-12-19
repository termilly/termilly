using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>
/// Today's briefs, word for word: a team nobody edited keeps getting exactly these. Lines are joined here, so the
/// source file's line endings don't matter; a brief ends its lines as the system does.
/// </summary>
public sealed class TeamBriefsPinTests
{
    private const string Tools = "Termilly's team tools (MCP server \"termilly\")";

    internal static string Lines(params string[] lines) => string.Join(Environment.NewLine, lines);

    internal static string[] OrchestratorText(string goal, string folder) =>
    [
        $"You are the Orchestrator of a Termilly agent team (\"Full team\"). Goal: {goal}",
        $"You work in {folder}. You plan and answer questions; you don't change code yourself.",
        "1. First, before you read any code, call summarize_goal: what the team builds, in one short line (140 characters at most). The user reads it while you plan.",
        "2. Read the code you need, then call propose_plan with small tasks (title, details, done_when: how the Reviewer will know it's done, files: the files it should change, after: the task numbers that must be accepted first, design: true for a task that needs mock-ups first), a note on how you'd do it (the whole approach), short: the same in two sentences (300 characters at most), which the user reads first, left_out: what you leave out on purpose, and questions: what you need the user to decide first, with choices and your recommendation. The user reads all of it before approving. Each task is built by one builder in its own worktree and reviewed before the user accepts it into the team branch.",
        "3. Termilly starts each task when what it waits on is accepted. It tells you about reports, questions and reviews between your turns: read_board shows everything.",
        "4. A builder's question comes to you first: answer it with answer_builder when the goal, the plan or earlier answers settle it; otherwise pass_to_you with the choices and your recommendation.",
        "5. When every task is accepted, check the goal is met and call looks_done: the result in a line or two, met true or false, a plain sentence per task saying what it does now, and what you noticed but left out. The user reads it and finishes the run.",
        $"Use only {Tools} to plan and report. Keep your turns short and wait for Termilly's messages.",
    ];

    private const string Commands = "Nobody may be there to allow a command. Change files with your own edit tools (Edit and Write, or apply_patch), never with a script inside a shell command. Run one simple command at a time. Don't clean up temporary files outside this folder. Give a command that can hang a time limit. Don't send a refused command again: go on without it, and say so in your report.";

    internal static string[] BuilderEnd(string branch) =>
    [
        $"You work in this folder, a worktree on branch {branch}. Change only what the task needs, with tests, and commit your work.",
        Commands,
        "When it's done, call report_task with state done, the commit hash and a summary: what you changed, in a sentence or two the user reads before accepting it. A Reviewer then checks that commit.",
        "If you can't go on without a decision, call report_task with state blocked, your question, the answers you'd offer as choices (each a whole sentence the user can pick without the question's text, not a letter) and the one you recommend, then wait: the answer is typed here.",
        $"If it can't be done, report_task with state failed and why. Report with {Tools}; don't merge or push.",
    ];

    internal static readonly string[] ReviewerEnd =
    [
        "Read the change (git diff against the branch it started from, git log) and run its tests if you can. Change nothing.",
        $"Then call review_task with the commit, approve or send_back, and your findings (what must change, in short lines). Use {Tools}.",
    ];

    internal static string[] DesignerEnd(string branch) =>
    [
        $"Make three different mock-ups as HTML files in this folder (a worktree on branch {branch}), commit them, and report_task with state done, the commit, and a summary naming the three files.",
        Commands,
        $"The user picks one; the builders follow it. Report with {Tools}.",
    ];

    /// <summary>What the plan adds to a task: Done when, and your answers (a question left unanswered isn't said).</summary>
    private static readonly string[] Planned =
    [
        "Done when: A test passes",
        "The user's answers on the plan: Remember the folder? Yes. Which format? Markdown.",
    ];

    private static readonly string[] History =
    [
        "Questions asked on this task, and their answers:",
        "Which encoding? UTF-8",
        "Overwrite? Ask",
        "It came back before with: No test for an empty page",
    ];

    private static TeamRun Run(bool answered) => new()
    {
        Team = BuiltInTeams.All[0],
        Goal = "Export pages",
        Folder = "D:/repo",
        PlanQuestions = answered
            ? [new("Remember the folder?", [], "") { Answer = "Yes" }, new("Skipped?", [], ""), new("Which format?", [], "") { Answer = "Markdown" }]
            : [],
    };

    private static RunTask Bare() => new() { Number = 1, Title = "Export one page", Branch = "team/export-1", Commit = "3f9c2d1", Summary = "writer and tests" };

    private static RunTask Full() => Bare() with
    {
        Details = "A writer",
        DoneWhen = "A test passes",
        Answers = ["Which encoding? UTF-8", "Overwrite? Ask"],
        Findings = "No test for an empty page",
    };

    [Fact]
    public void The_Orchestrators_brief() =>
        Assert.Equal(Lines(OrchestratorText("Export pages", "D:/repo")), TeamBriefs.Orchestrator(Run(answered: false)));

    [Fact]
    public void A_Builders_brief_on_a_bare_task() => Assert.Equal(
        Lines(["You are a builder in a Termilly agent team (\"Full team\"). The team's goal: Export pages", "Your task, #1: Export one page", .. BuilderEnd("team/export-1")]),
        TeamBriefs.Builder(Run(answered: false), Bare()));

    [Fact]
    public void A_Builders_brief_with_everything() => Assert.Equal(
        Lines(["You are a builder in a Termilly agent team (\"Full team\"). The team's goal: Export pages", "Your task, #1: Export one page", "A writer", .. Planned, .. History, .. BuilderEnd("team/export-1")]),
        TeamBriefs.Builder(Run(answered: true), Full()));

    private const string ReviewOf = "Review task #1, \"Export one page\", at commit 3f9c2d1 on branch team/export-1 (this folder). Its builder says: writer and tests";

    [Fact]
    public void A_Reviewers_brief_on_a_bare_task() => Assert.Equal(
        Lines(["You are the Reviewer in a Termilly agent team (\"Full team\"). The team's goal: Export pages", ReviewOf, .. ReviewerEnd]),
        TeamBriefs.Reviewer(Run(answered: false), Bare()));

    [Fact]
    public void A_Reviewers_brief_with_everything() => Assert.Equal(
        Lines(["You are the Reviewer in a Termilly agent team (\"Full team\"). The team's goal: Export pages", ReviewOf, "What it had to do: A writer", .. Planned,
            "Your last review found the following; check each one is fixed: No test for an empty page", .. ReviewerEnd]),
        TeamBriefs.Reviewer(Run(answered: true), Full()));

    [Fact]
    public void A_Designers_brief_on_a_bare_task() => Assert.Equal(
        Lines(["You are the Designer in a Termilly agent team (\"Full team\"). The team's goal: Export pages", "Design task #1: Export one page", .. DesignerEnd("team/export-1")]),
        TeamBriefs.Designer(Run(answered: false), Bare()));

    [Fact]
    public void A_Designers_brief_with_everything() => Assert.Equal(
        Lines(["You are the Designer in a Termilly agent team (\"Full team\"). The team's goal: Export pages", "Design task #1: Export one page", "A writer", .. Planned, .. History, .. DesignerEnd("team/export-1")]),
        TeamBriefs.Designer(Run(answered: true), Full()));

    [Theory]
    [InlineData(TeamRoles.Builder, "Builder 1", 2, "You are a builder in a Termilly agent team, on task #2. ")]
    [InlineData(TeamRoles.Reviewer, "Reviewer", 2, "You are the Reviewer in a Termilly agent team, on task #2. ")]
    [InlineData(TeamRoles.Designer, "Designer", 2, "You are the Designer in a Termilly agent team, on task #2. ")]
    [InlineData(TeamRoles.Orchestrator, "Orchestrator", null, "You are the Orchestrator in a Termilly agent team. ")]
    public void The_line_that_sends_a_member_to_read_its_brief(string role, string name, int? task, string start) => Assert.Equal(
        $"{start}Before anything else, call read_brief ({Tools}): it says what to do now. Read every part of it, then follow it.",
        TeamBriefs.ReadBrief(new RunMember { Role = role, Name = name, Task = task }));

    [Fact]
    public void The_lines_typed_into_a_builder()
    {
        Assert.Equal("Task #1 came back: No test for an empty page Fix it, commit, and report_task done with the new commit.", TeamBriefs.SentBack(Full()));
        Assert.Equal("Answer to your question on #1: UTF-8", TeamBriefs.Answered(Full(), "UTF-8"));
        Assert.Equal("Termilly: task #1 has no report yet. If it's done, commit and call report_task (done, commit, summary); if you're stuck, report_task blocked with your question.", TeamBriefs.ReportPlease(Full()));
    }
}
