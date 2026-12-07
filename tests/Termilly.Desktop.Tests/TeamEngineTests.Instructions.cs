using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>House rules and your own instructions: their place in a brief, on first start, restart and resume.</summary>
public sealed partial class TeamEngineTests
{
    private const string Rules = "Write in British English.";
    private const string Mine = "My own way.";
    private const string OwnId = "own";

    private static TeamDefinition Edited(string rules, string? instructions)
    {
        var full = BuiltInTeams.All.First(t => t.Id == BuiltInTeams.FullId);
        return full with { Id = OwnId, BuiltIn = false, HouseRules = rules, Members = [.. full.Members.Select(m => m with { Instructions = instructions })] };
    }

    /// <summary>Termilly's part of each brief when you wrote the instructions.</summary>
    private static string Without(string brief) => brief
        .Replace("Read the code you need, then call propose_plan with small tasks", "Call propose_plan with the tasks")
        .Replace("Keep your turns short and wait", "Wait")
        .Replace("Change only what the task needs, with tests, and commit your work.", "Commit your work.")
        .Replace("Read the change (git diff against the branch it started from, git log) and run its tests if you can. ", "")
        .Replace("Make three different mock-ups as HTML files in this folder (a worktree on branch", "You work in this folder, a worktree on branch")
        .Replace("), commit them, and", ". Commit your mock-ups, and")
        .Replace("naming the three files", "naming the files");

    private static string Expected(string rules, string? instructions, string today) =>
        (rules.Length > 0 ? rules + Environment.NewLine : "") + (instructions is null ? today : instructions + Environment.NewLine + Without(today));

    [Theory]
    [InlineData("", null)]
    [InlineData(Rules, null)]
    [InlineData("", Mine)]
    [InlineData(Rules, Mine)]
    [InlineData("  ", "  ")]
    public void Every_member_gets_the_same_order_on_first_start_and_restart(string rules, string? instructions)
    {
        _teams.Mine.Add(Edited(rules, instructions));
        var blank = string.IsNullOrWhiteSpace(instructions);
        string Brief(string today) => Expected(rules.Trim(), blank ? null : instructions, today);

        var run = Start(OwnId);
        Gave(run, "orchestrator", "p-orch", Brief(OrchestratorNow()), Brief(OrchestratorNow()));
        _engine.ProposePlan("p-orch", [new("Export one page", "A writer", [], false), new("Sketch the menu", "", [], true)], "");
        _engine.ApprovePlan(run.Id);
        Gave(run, "b1", "p-b1", Brief(BuilderNow(run)), Brief(BuilderNow(run)));
        Gave(run, "designer", "p-des", Brief(DesignerNow(run)), Brief(DesignerNow(run)));
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, "3f9c2d1", "writer", "");
        Gave(run, "reviewer", "p-rev", Brief(ReviewerNow(run)), Brief(ReviewerNow(run)));

        _engine.AfterRestart();

        string Again(string today) => $"{Brief(today)}\n\n{Restarted}";
        Gave(run, "b1", "p-b1b", Again(BuilderNow(run)), Again(BuilderNow(run)));
        Gave(run, "designer", "p-des2", Again(DesignerNow(run)), Again(DesignerNow(run)));
        Gave(run, "reviewer", "p-rev2", Again(ReviewerNow(run)), Again(ReviewerNow(run)));
    }

    [Theory]
    [InlineData("", null)]
    [InlineData(Rules, null)]
    [InlineData("", Mine)]
    [InlineData(Rules, Mine)]
    public void A_resume_keeps_the_team_as_it_was_when_the_run_started(string rules, string? instructions)
    {
        _teams.Mine.Add(Edited(rules, instructions));
        var run = Start(OwnId);
        Opened(run, "p-orch");
        _engine.ProposePlan("p-orch", [new("Export one page", "A writer", [], false), new("Sketch the menu", "", [], true)], "");
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _engine.MemberOpened(run.Id, "designer", "p-des");
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, "3f9c2d1", "writer", "");
        _engine.MemberOpened(run.Id, "reviewer", "p-rev");
        _engine.CloseForNow(run.Id);
        _teams.Mine[0] = Edited("Other rules.", "Another way.");

        _engine.Resume(run.Id);

        string Whole(string today) => $"{Expected(rules, instructions, today)}\n\n{Back}";
        Gave(run, "orchestrator", "p-orch2", Whole(OrchestratorNow()), Whole(OrchestratorNow()));
        Gave(run, "b1", "p-b1b", Whole(BuilderNow(run)), Whole(BuilderNow(run)));
        Gave(run, "designer", "p-des2", Whole(DesignerNow(run)), Whole(DesignerNow(run)));
        Gave(run, "reviewer", "p-rev2", Whole(ReviewerNow(run)), Whole(ReviewerNow(run)));
    }
}
