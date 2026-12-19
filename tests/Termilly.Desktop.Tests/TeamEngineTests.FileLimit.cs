using System.IO;
using Termilly.Desktop.Services;
using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>A specialist's file limit on the commit it reports, the files listed by git itself from a real repository.</summary>
public sealed partial class TeamEngineTests
{
    private const string LimitBranch = "team/limit";

    /// <summary>A repository with a task branch off the team branch; the fake git asks it for the changed files.</summary>
    private sealed class Repository : IDisposable
    {
        private readonly string _root = Path.Combine(Path.GetTempPath(), $"termilly-limit-{Guid.NewGuid():N}");

        public Repository(Git fake)
        {
            Directory.CreateDirectory(_root);
            Run("init", "-q", "-b", LimitBranch);
            Run("config", "user.email", "test@example.com");
            Run("config", "user.name", "Test");
            Write("docs/guide.md", "a guide long enough for git to see it renamed\n");
            Write("src/app.cs", "code\n");
            Commit();
            Run("switch", "-q", "-c", "task");
            var real = new TeamGit(TestServices.Git, TestServices.Runner);
            fake.Changed = commit => real.ChangedPaths(_root, LimitBranch, commit);
        }

        public string Run(params string[] args) => TestServices.Git.Text(_root, args);

        public void Write(string path, string text)
        {
            var full = Path.Combine(_root, path);
            Directory.CreateDirectory(Path.GetDirectoryName(full)!);
            File.WriteAllText(full, text);
        }

        public string Commit()
        {
            Run("add", "-A");
            Run("commit", "-q", "-m", "work");
            return Run("rev-parse", "HEAD");
        }

        public void Dispose()
        {
            foreach (var file in Directory.EnumerateFiles(_root, "*", SearchOption.AllDirectories))
            {
                File.SetAttributes(file, FileAttributes.Normal);
            }
            Directory.Delete(_root, recursive: true);
        }
    }

    private TeamRun Reporting(params string[] files)
    {
        var docs = SpecialistSpec(Docs);
        _teams.Mine.Add(WithSpecialists(2, docs with { Specialist = docs.Specialist! with { Files = files } }));
        var run = Start(OwnId);
        Opened(run, "p-orch");
        _engine.ProposePlan("p-orch", [For("Guide", Docs)], "");
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "s1", "p-docs");
        return run;
    }

    private string ReportDone(string commit) => _engine.Report("p-docs", TeamEngine.Outcomes.Done, commit, "guide", "");

    [Fact]
    public void A_commit_outside_the_patterns_goes_back_before_any_review_and_a_fixed_one_goes_on()
    {
        using var repo = new Repository(_git);
        var run = Reporting("docs/**", "*.md");
        repo.Write("docs/guide.md", "better\n");
        repo.Write("src/app.cs", "changed\n");
        var opened = _terms.Opened.Count;

        var answer = ReportDone(repo.Commit());

        Assert.Equal("Not sent to review: src/app.cs is outside the files you may change (docs/**, *.md). Put them back as they were, commit, and report again.", answer);
        var task = run.Tasks[0];
        Assert.Equal((TeamTaskStates.Working, "s1", 0, 0), (task.State, task.Member, task.Rounds, task.ReviewRounds));
        Assert.Equal(opened, _terms.Opened.Count);
        var message = run.Messages[^1];
        Assert.Equal((TeamParties.Termilly, "s1", MessageKinds.SendBack), (message.From, message.To, message.Kind));
        Assert.Contains("src/app.cs", message.Text);

        repo.Write("src/app.cs", "code\n");
        ReportDone(repo.Commit());

        Assert.Equal(TeamTaskStates.InReview, task.State);
        Assert.Equal("reviewer", _terms.Opened[^1].Member);
    }

    [Fact]
    public void A_rename_out_of_an_allowed_folder_and_a_deleted_file_are_caught()
    {
        using var repo = new Repository(_git);
        Reporting("docs/**");
        repo.Run("config", "diff.renames", "true");
        repo.Run("mv", "docs/guide.md", "guide moved.md");
        repo.Run("rm", "-q", "src/app.cs");

        var answer = ReportDone(repo.Commit());

        Assert.Contains("guide moved.md, src/app.cs are outside", answer);
    }

    [Fact]
    public void Every_file_is_checked_past_the_most_a_run_lists()
    {
        using var repo = new Repository(_git);
        Reporting("docs/**");
        for (var i = 0; i <= TaskWork.MostFiles; i++)
        {
            repo.Write($"docs/{i:000}.md", "x");
        }
        repo.Write("zz.txt", "x");

        Assert.Contains("zz.txt is outside", ReportDone(repo.Commit()));
    }

    /// <summary>Another task's work lands on the team branch while this one is being done.</summary>
    private static void LandMeanwhile(Repository repo)
    {
        repo.Run("switch", "-q", LimitBranch);
        repo.Write("src/other.cs", "landed meanwhile\n");
        repo.Commit();
        repo.Run("switch", "-q", "task");
    }

    [Fact]
    public void An_earlier_commit_outside_the_patterns_is_caught_after_a_later_one_inside_them()
    {
        using var repo = new Repository(_git);
        Reporting("docs/**");
        repo.Write("src/app.cs", "changed\n");
        repo.Commit();
        repo.Write("docs/guide.md", "better\n");

        Assert.Contains("src/app.cs is outside", ReportDone(repo.Commit()));
    }

    [Theory]
    [InlineData("merge")]
    [InlineData("rebase")]
    public void What_came_from_the_team_branch_is_not_the_tasks(string how)
    {
        using var repo = new Repository(_git);
        var run = Reporting("docs/**");
        repo.Write("docs/guide.md", "better\n");
        repo.Commit();
        LandMeanwhile(repo);
        repo.Run(how, "-q", LimitBranch);

        ReportDone(repo.Run("rev-parse", "HEAD"));

        Assert.Equal(TeamTaskStates.InReview, run.Tasks[0].State);
    }

    [Fact]
    public void The_same_change_the_team_branch_already_has_is_not_counted()
    {
        using var repo = new Repository(_git);
        var run = Reporting("docs/**");
        repo.Write("src/app.cs", "the same fix\n");
        repo.Write("docs/guide.md", "better\n");
        var head = repo.Commit();
        repo.Run("switch", "-q", LimitBranch);
        repo.Write("src/app.cs", "the same fix\n");
        repo.Commit();
        repo.Run("switch", "-q", "task");

        ReportDone(head);

        Assert.Equal(TeamTaskStates.InReview, run.Tasks[0].State);
    }

    [Fact]
    public void An_edit_the_merge_would_carry_to_a_renamed_file_is_caught()
    {
        using var repo = new Repository(_git);
        var run = Reporting("docs/**");
        repo.Write("docs/guide.md", "a guide long enough for git to see it renamed\nand more\n");
        var head = repo.Commit();
        repo.Run("switch", "-q", LimitBranch);
        repo.Run("mv", "docs/guide.md", "src/guide.md");
        repo.Commit();
        repo.Run("switch", "-q", "task");
        var opened = _terms.Opened.Count;

        Assert.Contains("src/guide.md is outside", ReportDone(head));

        Assert.Equal(TeamTaskStates.Working, run.Tasks[0].State);
        Assert.Equal(opened, _terms.Opened.Count);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_rename_landed_after_the_report_sends_the_task_back_instead_of_merging_it(bool autoAccept)
    {
        using var repo = new Repository(_git);
        var run = Reporting("docs/**");
        repo.Write("docs/guide.md", "a guide long enough for git to see it renamed\nand more\n");
        var head = repo.Commit();
        ReportDone(head);
        _engine.MemberOpened(run.Id, "reviewer", "p-rev");
        repo.Run("switch", "-q", LimitBranch);
        repo.Run("mv", "docs/guide.md", "src/guide.md");
        repo.Commit();
        _engine.SetAutoAccept(run.Id, autoAccept);
        _engine.Review("p-rev", head, approve: true, "");
        if (!autoAccept)
        {
            await _engine.LandAsync(run.Id, 1);
        }

        Assert.Empty(_git.Landed);
        Assert.Equal((TeamTaskStates.Working, "s1"), (run.Tasks[0].State, run.Tasks[0].Member));
        Assert.Contains("src/guide.md is outside the files you may change (docs/**)", run.Tasks[0].Findings);
    }

    [Fact]
    public async Task A_conflict_that_came_after_the_report_is_refused_without_a_stuck_team_branch()
    {
        using var repo = new Repository(_git);
        var run = Reporting("docs/**");
        repo.Write("docs/guide.md", "the task's\n");
        var head = repo.Commit();
        ReportDone(head);
        _engine.MemberOpened(run.Id, "reviewer", "p-rev");
        _engine.Review("p-rev", head, approve: true, "");
        repo.Run("switch", "-q", LimitBranch);
        repo.Write("docs/guide.md", "the team's\n");
        repo.Commit();

        await _engine.LandAsync(run.Id, 1);

        Assert.Empty(_git.Landed);
        Assert.DoesNotContain(run.Inbox, i => i.Kind == InboxKinds.Stuck);
        Assert.Equal((RunStates.Running, TeamTaskStates.Working), (run.State, run.Tasks[0].State));
        Assert.Contains("Rebase your branch onto the team branch", run.Tasks[0].Findings);
        Assert.Contains("docs/guide.md", run.Tasks[0].Findings);
    }

    [Fact]
    public void A_merge_git_has_messages_about_is_still_checked()
    {
        using var repo = new Repository(_git);
        repo.Run("switch", "-q", LimitBranch);
        repo.Write("src/app.cs", "one\ntwo\nthree\nfour\nfive\n");
        repo.Run("commit", "-q", "-a", "-m", "longer");
        repo.Run("switch", "-q", "-C", "task");
        Reporting("docs/**");
        repo.Write("src/app.cs", "ONE\ntwo\nthree\nfour\nfive\n");
        var head = repo.Commit();
        repo.Run("switch", "-q", LimitBranch);
        repo.Write("src/app.cs", "one\ntwo\nthree\nfour\nFIVE\n");
        repo.Commit();
        repo.Run("switch", "-q", "task");

        Assert.Contains("src/app.cs is outside", ReportDone(head));
    }

    [Fact]
    public void A_commit_that_does_not_merge_is_refused_saying_why()
    {
        using var repo = new Repository(_git);
        var run = Reporting("docs/**");
        repo.Write("docs/guide.md", "the task's\n");
        var head = repo.Commit();
        repo.Run("switch", "-q", LimitBranch);
        repo.Write("docs/guide.md", "the team's\n");
        repo.Commit();
        repo.Run("switch", "-q", "task");

        var refused = Assert.Throws<TeamRuleException>(() => ReportDone(head));

        Assert.Contains("Rebase your branch onto the team branch", refused.Message);
        Assert.Equal(TeamTaskStates.Working, run.Tasks[0].State);
    }

    [Fact]
    public void A_change_made_in_the_specialists_own_merge_commit_is_caught()
    {
        using var repo = new Repository(_git);
        Reporting("docs/**");
        repo.Write("docs/guide.md", "better\n");
        repo.Commit();
        LandMeanwhile(repo);
        repo.Run("merge", "-q", "--no-commit", LimitBranch);
        repo.Write("src/app.cs", "slipped into the merge\n");

        var answer = ReportDone(repo.Commit());

        Assert.Contains("src/app.cs is outside", answer);
        Assert.DoesNotContain("src/other.cs", answer);
    }

    /// <summary>git whose list of files is cut off, though it ended well.</summary>
    private sealed class CutOff : IProcessRunner
    {
        public ProcessResult Run(ProcessRequest request) =>
            new(0, System.Text.Encoding.UTF8.GetBytes("docs/a.md"), "", request.Arguments.Contains("diff"));

        public Task<ProcessResult> RunAsync(ProcessRequest request, CancellationToken cancel = default) => Task.FromResult(Run(request));
    }

    [Fact]
    public void A_cut_off_list_of_files_refuses_the_report()
    {
        var run = Reporting("docs/**");
        var cut = new TeamGit(new LocalGit(new CutOff()), TestServices.Runner);
        _git.Changed = commit => cut.ChangedPaths(".", LimitBranch, commit);

        var refused = Assert.Throws<TeamRuleException>(() => ReportDone("3f9c2d1"));

        Assert.Contains("more than Termilly reads", refused.Message);
        Assert.Equal(TeamTaskStates.Working, run.Tasks[0].State);
    }

    [Fact]
    public void A_report_is_refused_when_git_cannot_list_the_files()
    {
        var run = Reporting("docs/**");
        _git.Changed = _ => throw new IOException("bad object");

        var refused = Assert.Throws<TeamRuleException>(() => ReportDone("3f9c2d1"));

        Assert.Contains("bad object", refused.Message);
        Assert.Equal(TeamTaskStates.Working, run.Tasks[0].State);
    }

    [Fact]
    public void A_specialist_without_patterns_is_not_checked_nor_told_of_a_limit()
    {
        _git.Changed = _ => throw new InvalidOperationException("checked");
        var run = Reporting();

        ReportDone("3f9c2d1");

        Assert.Equal(TeamTaskStates.InReview, run.Tasks[0].State);
        Assert.DoesNotContain(_terms.Opened, o => o.Prompt.Contains("You may change only"));
    }

    [Fact]
    public void A_Builder_is_not_checked()
    {
        _git.Changed = _ => throw new InvalidOperationException("checked");
        var docs = SpecialistSpec(Docs);
        _teams.Mine.Add(WithSpecialists(2, docs with { Specialist = docs.Specialist! with { Files = ["docs/**"] } }));
        var run = Start(OwnId);
        Opened(run, "p-orch");
        _engine.ProposePlan("p-orch", [For("Code", "")], "");
        _engine.ApprovePlan(run.Id);
        _engine.MemberOpened(run.Id, "b1", "p-b1");

        _engine.Report("p-b1", TeamEngine.Outcomes.Done, "3f9c2d1", "code", "");

        Assert.Equal(TeamTaskStates.InReview, run.Tasks[0].State);
    }

    [Fact]
    public void The_specialists_brief_says_its_limit()
    {
        Reporting("docs/**", "README.md");

        Assert.Contains("You may change only these files: docs/**, README.md", _terms.Opened[^1].Prompt);
    }
}
