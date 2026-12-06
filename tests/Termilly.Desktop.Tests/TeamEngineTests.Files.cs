using System.IO;
using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>Markdown files picked for a run: read when it starts and added to the goal, their paths kept.</summary>
public sealed partial class TeamEngineTests
{
    private const string Written = "Build the export";

    private TeamRun StartWith(params string[] files) =>
        _engine.Start(new RunStart(BuiltInTeams.FullId, Written, "D:/repo", "", "", Show: false, null, Files: files));

    [Fact]
    public void The_goal_gets_each_file_under_its_path_heading_in_order_after_the_written_goal()
    {
        _files.Texts["D:/repo/docs/a.md"] = "Alpha text";
        _files.Texts["D:/repo/docs/b.md"] = "Beta text";

        var run = StartWith("D:/repo/docs/a.md", "D:/repo/docs/b.md");

        Assert.Equal($"{Written}\n\n## docs/a.md\n\nAlpha text\n\n## docs/b.md\n\nBeta text", run.Goal);
        Assert.Equal(["D:/repo/docs/a.md", "D:/repo/docs/b.md"], run.Files);
    }

    [Fact]
    public void A_file_outside_the_folder_keeps_its_whole_path_as_heading()
    {
        _files.Texts["E:/notes/plan.md"] = "Plan";

        var run = StartWith("E:/notes/plan.md");

        Assert.Contains("## E:/notes/plan.md\n\nPlan", run.Goal);
    }

    [Fact]
    public void A_file_that_cant_be_read_stays_in_the_goal_as_a_note_and_the_start_goes_on()
    {
        _files.Texts["D:/repo/ok.md"] = "Fine";

        var run = StartWith("D:/repo/gone.md", "D:/repo/ok.md");

        Assert.Contains("## gone.md\n\nThis file could not be read when the run started.", run.Goal);
        Assert.Contains("## ok.md\n\nFine", run.Goal);
        Assert.Equal(2, run.Files.Count);
    }

    [Fact]
    public void A_run_with_no_files_keeps_its_goal_exactly_and_the_run_name_comes_from_the_written_goal()
    {
        var plain = StartWith();
        Assert.Equal(Written, plain.Goal);
        Assert.Empty(plain.Files);

        _files.Texts["D:/repo/a.md"] = "Long text that must not become the name";
        var withFile = StartWith("D:/repo/a.md");
        Assert.Equal(plain.Name, withFile.Name);
        Assert.Equal(Written, withFile.Asked);
    }

    [Fact]
    public void An_agent_starts_a_team_with_files_and_without_them()
    {
        _files.Texts["D:/repo/spec.md"] = "Spec";

        _engine.StartFromAgent("p-asker", "full team", "With", "D:/repo", ["D:/repo/spec.md"]);
        _engine.StartFromAgent("p-asker", "full team", "Without", "D:/repo");

        var runs = _engine.Runs();
        Assert.Contains("## spec.md\n\nSpec", runs[0].Goal);
        Assert.Equal(["D:/repo/spec.md"], runs[0].Files);
        Assert.Equal("Without", runs[1].Goal);
        Assert.Empty(runs[1].Files);
    }

    [Fact]
    public void A_files_text_keeps_its_whitespace_so_an_indented_code_block_stays_code()
    {
        _files.Texts["D:/repo/code.md"] = "    indented();\n";

        var run = StartWith("D:/repo/code.md");

        Assert.EndsWith("## code.md\n\n    indented();\n", run.Goal);
    }

    [Fact]
    public void An_empty_path_in_the_page_payload_becomes_a_note_and_the_start_goes_on()
    {
        var run = StartWith("", "  ");

        Assert.Equal(2, run.Files.Count);
        Assert.Contains("This file could not be read when the run started.", run.Goal);
        Assert.NotNull(_engine.Runs().SingleOrDefault(r => r.Id == run.Id));
    }
}

public sealed class TeamFilesTests
{
    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("bad\0path.md")]
    [InlineData("D:/no/such/folder/x.md")]
    public void A_path_that_cant_be_read_gives_null_whatever_is_wrong_with_it(string path) => Assert.Null(new TeamFiles().Read(path));

    [Fact]
    public void A_file_is_read_as_it_is_with_its_first_line_indentation()
    {
        var path = Path.Combine(Path.GetTempPath(), $"team-files-{Guid.NewGuid():N}.md");
        File.WriteAllText(path, "    code();\n");
        try
        {
            Assert.Equal("    code();\n", new TeamFiles().Read(path));
        }
        finally
        {
            File.Delete(path);
        }
    }
}
