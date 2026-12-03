using System.IO;
using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>The plan before a run starts (research/mockups/team-plan, 2A): what you read before you approve, your answers, and Abort.</summary>
public sealed partial class TeamEngineTests
{
    [Fact]
    public void A_To_do_tasks_run_is_named_by_its_title_without_the_colon_before_its_description()
    {
        Assert.Equal("Fix login", TeamEngine.NameOf("Fix login:\nCheck src/.config first"));
    }

    private TeamRun PlannedWithDetails()
    {
        var run = Start();
        var orch = Opened(run, "p-orch");
        _engine.ProposePlan(orch, [new("Export one page", "A writer", [], false, "A test turns a page into the Markdown expected", ["js/notepadexport.js"]), new("Menu item", "", [1], false)],
            "One function both menu items use.", new PlanExtras(["Copying pictures"], [new PlanQuestion("Remember the last folder?", ["Ask every time", "Last folder"], "Last folder")]));
        return run;
    }

    [Fact]
    public void The_plan_keeps_how_each_task_is_checked_its_files_what_is_left_out_and_questions_for_you()
    {
        var run = PlannedWithDetails();

        Assert.Equal("A test turns a page into the Markdown expected", run.Tasks[0].DoneWhen);
        Assert.Equal(["js/notepadexport.js"], run.Tasks[0].Files);
        Assert.Equal("One function both menu items use.", run.PlanNote);
        Assert.Equal(["Copying pictures"], run.PlanLeftOut);
        Assert.Equal("Remember the last folder?", Assert.Single(run.PlanQuestions).Question);
    }

    [Fact]
    public void Your_answers_go_to_the_Orchestrator_and_into_each_builders_brief()
    {
        var run = PlannedWithDetails();

        _engine.ApprovePlan(run.Id, ["Ask every time"]);

        Assert.Equal("Ask every time", run.PlanQuestions[0].Answer);
        // Typed now, or kept until its turn ends.
        var toOrchestrator = _terms.Typed.Where(t => t.Pane == "p-orch").Select(t => t.Text).Concat(run.Pending.Select(p => p.Text));
        Assert.Contains(toOrchestrator, t => t.Contains("Remember the last folder? Ask every time", StringComparison.Ordinal));
        Assert.Contains("Remember the last folder? Ask every time", _terms.Opened[^1].Prompt, StringComparison.Ordinal);
    }

    [Fact]
    public void Approving_without_answering_takes_the_Orchestrators_suggestion()
    {
        var run = PlannedWithDetails();

        _engine.ApprovePlan(run.Id, []);

        Assert.Equal("Last folder", run.PlanQuestions[0].Answer);
    }

    [Fact]
    public void Abort_while_the_plan_waits_leaves_nothing_the_run_made()
    {
        var run = Planned();

        _engine.Abort(run.Id);

        Assert.Empty(_engine.Runs());
        Assert.Contains("p-orch", _terms.Closed);
        Assert.Contains(run.LandingFolder, _git.Removed);
        Assert.Equal([run.TeamBranch], _git.Dropped);
        Assert.Contains("release todo1", _todo.ByTask);
    }

    [Fact]
    public void Abort_once_the_plan_is_approved_is_refused_delete_keeps_the_work()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);

        Assert.Throws<TeamRuleException>(() => _engine.Abort(run.Id));
        Assert.Single(_engine.Runs());
    }

    [Fact]
    public void Abort_that_git_cant_finish_keeps_the_run_to_try_again_or_delete()
    {
        var run = Planned();
        _git.RemoveThrows = new IOException("The folder is in use");

        Assert.Throws<TeamRuleException>(() => _engine.Abort(run.Id));
        Assert.Single(_engine.Runs());
        Assert.DoesNotContain("release todo1", _todo.ByTask);
    }

    [Fact]
    public void Abort_keeps_a_landing_worktree_someone_put_files_in()
    {
        var run = Planned();
        _git.Touched.Add(run.LandingFolder);

        _engine.Abort(run.Id);

        Assert.DoesNotContain(run.LandingFolder, _git.Removed);
        Assert.Empty(_git.Dropped); // its branch is checked out there
    }

    [Fact]
    public void Approving_a_plan_that_was_replaced_meanwhile_is_refused()
    {
        var run = PlannedWithDetails();
        var first = run.Inbox.First(i => i.Kind == InboxKinds.Plan && i.Answer is null).Id;
        _engine.ProposePlan("p-orch", [new("Other", "", [], false)], "");

        Assert.Throws<TeamRuleException>(() => _engine.ApprovePlan(run.Id, ["Ask every time"], first));
        Assert.Equal(RunStates.PlanReady, run.State);
    }

    [Fact]
    public void Done_when_reaches_the_builder_and_the_Reviewer()
    {
        var run = PlannedWithDetails();
        _engine.ApprovePlan(run.Id, []);

        Assert.Contains("A test turns a page into the Markdown expected", _terms.Opened[^1].Prompt, StringComparison.Ordinal);
        Assert.Contains("A test turns a page into the Markdown expected", TeamBriefs.Reviewer(run, run.Tasks[0]), StringComparison.Ordinal);
        Assert.Contains("Remember the last folder? Last folder", TeamBriefs.Designer(run, run.Tasks[0]), StringComparison.Ordinal);
    }

    [Fact]
    public async Task An_accepted_tasks_folder_with_someones_files_stays_and_you_are_told()
    {
        var run = Planned();
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");
        _git.Touched.Add(run.Tasks[0].Folder!);
        _engine.Report("p-b1", TeamEngine.Outcomes.Done, "3f9c2d1", "done", "");
        _engine.MemberOpened(run.Id, "reviewer", "p-rev");
        _engine.Review("p-rev", "3f9c2d1", approve: true, "");

        await _engine.LandAsync(run.Id, 1);

        Assert.Equal(TeamTaskStates.Landed, run.Tasks[0].State);
        Assert.DoesNotContain(run.Tasks[0].Folder, _git.Removed);
        Assert.Contains(run.Messages, m => m.To == TeamParties.You && m.Text.Contains(run.Tasks[0].Folder!, StringComparison.Ordinal));
    }
}
