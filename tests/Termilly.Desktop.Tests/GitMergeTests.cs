using System.IO;
using System.Text;

namespace Termilly.Desktop.Tests;

/// <summary>
/// Merge conflicts in the Git window (#113): what the repository is in the middle of, each conflicted file read as
/// the parts both sides agree on and the conflicts between them, a resolved file written and staged, and Abort.
/// </summary>
public sealed class GitMergeTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "termilly-merge-" + Guid.NewGuid().ToString("N"));
    private string Repo => Path.Combine(_root, "repo");
    private const long MaxBytes = 1 << 20;

    public GitMergeTests()
    {
        Directory.CreateDirectory(Repo);
        Git("init", "-q", "-b", "main");
        Git("config", "user.name", "Test");
        Git("config", "user.email", "test@example.com");
        Git("config", "core.autocrlf", "false");
        Git("config", "merge.conflictStyle", "merge");
        Write("a.css", "one\ntwo\nthree\nfour\n");
        Git("add", "-A");
        Git("commit", "-q", "-m", "base");
    }

    public void Dispose()
    {
        try
        {
            foreach (var file in Directory.EnumerateFiles(_root, "*", SearchOption.AllDirectories))
            {
                File.SetAttributes(file, FileAttributes.Normal);
            }
            Directory.Delete(_root, recursive: true);
        }
        catch (IOException)
        {
            // a test's temporary folder: left for the system to clear
        }
    }

    private string Git(params string[] args) => TestServices.Git.Text(Repo, args);
    private void Write(string name, string text) => File.WriteAllText(Path.Combine(Repo, name), text);
    private string Read(string name) => File.ReadAllText(Path.Combine(Repo, name));

    /// <summary>"feature" changes line two one way, main another, and main merges feature in: a conflict.</summary>
    private void Conflict(string ours = "two (main)", string theirs = "two (feature)", string ending = "\n")
    {
        string Text(string two) => string.Join(ending, "one", two, "three", "four") + ending;
        if (ending != "\n")
        {
            Write("a.css", Text("two"));
            Git("commit", "-q", "-am", "endings");
        }
        Git("checkout", "-q", "-b", "feature");
        Write("a.css", Text(theirs));
        Git("commit", "-q", "-am", "feature");
        Git("checkout", "-q", "main");
        Write("a.css", Text(ours));
        Git("commit", "-q", "-am", "main");
        Assert.ThrowsAny<IOException>(() => Git("merge", "feature"));
    }

    [Fact]
    public void A_repository_not_merging_says_so()
    {
        Assert.Null(GitView.Status(Repo, TestServices.GitRunner).Merge);
    }

    [Fact]
    public void A_merge_under_way_says_what_merges_into_what_till_it_is_committed()
    {
        Conflict();
        var merge = GitView.Status(Repo, TestServices.GitRunner).Merge;
        Assert.Equal(new GitMergeState(MergeKinds.Merge, "main", "feature"), merge);

        GitConflicts.Resolve(Repo, "a.css", "one\ntwo\nthree\nfour\n", GitConflicts.Read(Repo, "a.css", MaxBytes, TestServices.GitRunner).Version, TestServices.GitRunner);
        Assert.NotNull(GitView.Status(Repo, TestServices.GitRunner).Merge); // settled, not yet committed: still merging

        GitWrites.Commit(Repo, "Merge feature into main", all: false, TestServices.GitRunner);
        Assert.Null(GitView.Status(Repo, TestServices.GitRunner).Merge);
        Assert.Equal(2, Git("rev-list", "--parents", "-n1", "HEAD").Trim().Split(' ').Length - 1);
    }

    [Fact]
    public void A_conflicted_file_reads_as_the_parts_both_sides_agree_on_and_the_conflict()
    {
        Conflict();
        var file = GitConflicts.Read(Repo, "a.css", MaxBytes, TestServices.GitRunner);

        Assert.Equal("HEAD", file.OursLabel);
        Assert.Equal("feature", file.TheirsLabel);
        Assert.Collection(file.Parts,
            p => Assert.Equal(["one"], p.Same!),
            p => { Assert.Equal(["two (main)"], p.Ours!); Assert.Equal(["two (feature)"], p.Theirs!); Assert.Null(p.Same); },
            p => Assert.Equal(["three", "four"], p.Same!));
    }

    [Fact]
    public void The_common_ancestor_lines_of_a_diff3_conflict_are_left_out()
    {
        Git("config", "merge.conflictStyle", "diff3");
        Conflict();
        var conflict = GitConflicts.Read(Repo, "a.css", MaxBytes, TestServices.GitRunner).Parts.Single(p => p.Same is null);
        Assert.Equal(["two (main)"], conflict.Ours!);
        Assert.Equal(["two (feature)"], conflict.Theirs!);
    }

    [Fact]
    public void A_resolved_file_is_written_with_its_own_line_endings_and_staged()
    {
        Conflict(ending: "\r\n");
        var file = GitConflicts.Read(Repo, "a.css", MaxBytes, TestServices.GitRunner);
        Assert.Equal(["one"], file.Parts[0].Same!); // no \r left on the lines

        GitConflicts.Resolve(Repo, "a.css", "one\ntwo (both)\nthree\nfour\n", file.Version, TestServices.GitRunner);

        Assert.Equal("one\r\ntwo (both)\r\nthree\r\nfour\r\n", Read("a.css"));
        var status = GitView.Status(Repo, TestServices.GitRunner);
        Assert.Empty(status.Conflicted);
        Assert.Contains(status.Staged, f => f.Path == "a.css");
    }

    [Fact]
    public void A_file_partly_settled_is_written_with_markers_left_and_not_staged()
    {
        Conflict();
        var file = GitConflicts.Read(Repo, "a.css", MaxBytes, TestServices.GitRunner);
        var partly = "one\n<<<<<<< HEAD\ntwo (main)\n=======\ntwo (feature)\n>>>>>>> feature\nthree\nfour (edited)\n";

        var version = GitConflicts.Resolve(Repo, "a.css", partly, file.Version, TestServices.GitRunner, stage: false).Version;

        Assert.Equal(partly, Read("a.css"));
        Assert.Contains(GitView.Status(Repo, TestServices.GitRunner).Conflicted, f => f.Path == "a.css");
        Assert.Equal(GitConflicts.Read(Repo, "a.css", MaxBytes, TestServices.GitRunner).Version, version);
    }

    [Fact]
    public void A_staged_file_unsettled_again_is_a_conflict_again()
    {
        Conflict();
        var file = GitConflicts.Read(Repo, "a.css", MaxBytes, TestServices.GitRunner);
        var settled = GitConflicts.Resolve(Repo, "a.css", "one\ntwo\nthree\nfour\n", file.Version, TestServices.GitRunner).Version;
        Assert.Empty(GitView.Status(Repo, TestServices.GitRunner).Conflicted);

        var again = "one\n<<<<<<< HEAD\ntwo (main)\n=======\ntwo (feature)\n>>>>>>> feature\nthree\nfour\n";
        GitConflicts.Resolve(Repo, "a.css", again, settled, TestServices.GitRunner, stage: false);

        Assert.Equal(again, Read("a.css"));
        Assert.Contains(GitView.Status(Repo, TestServices.GitRunner).Conflicted, f => f.Path == "a.css");
        Assert.ThrowsAny<IOException>(() => GitWrites.Commit(Repo, "too soon", all: false, TestServices.GitRunner));
    }

    [Fact]
    public void A_file_changed_since_it_was_read_is_not_written_over()
    {
        Conflict();
        var file = GitConflicts.Read(Repo, "a.css", MaxBytes, TestServices.GitRunner);
        Write("a.css", Read("a.css") + "typed in an editor meanwhile\n");

        Assert.Throws<InvalidOperationException>(() => GitConflicts.Resolve(Repo, "a.css", "one\n", file.Version, TestServices.GitRunner));
        Assert.Contains("typed in an editor meanwhile", Read("a.css"));
    }

    [Fact]
    public void A_file_without_conflict_markers_is_not_read_as_a_conflict()
    {
        Assert.Throws<InvalidOperationException>(() => GitConflicts.Read(Repo, "a.css", MaxBytes, TestServices.GitRunner));
    }

    [Fact]
    public void Abort_puts_the_branch_and_the_file_back_as_before_the_merge()
    {
        Conflict();
        var before = Git("rev-parse", "HEAD").Trim();

        GitConflicts.Abort(Repo, TestServices.GitRunner);

        Assert.Null(GitView.Status(Repo, TestServices.GitRunner).Merge);
        Assert.Equal(before, Git("rev-parse", "HEAD").Trim());
        Assert.Equal("one\ntwo (main)\nthree\nfour\n", Read("a.css"));
    }

    [Fact]
    public void Abort_refuses_when_nothing_is_being_merged()
    {
        Assert.Throws<InvalidOperationException>(() => GitConflicts.Abort(Repo, TestServices.GitRunner));
    }

    [Fact]
    public void A_rebase_that_stopped_on_a_conflict_says_it_is_a_rebase()
    {
        Git("checkout", "-q", "-b", "feature");
        Write("a.css", "one\ntwo (feature)\nthree\nfour\n");
        Git("commit", "-q", "-am", "feature");
        Git("checkout", "-q", "main");
        Write("a.css", "one\ntwo (main)\nthree\nfour\n");
        Git("commit", "-q", "-am", "main");
        Git("checkout", "-q", "feature");
        Assert.ThrowsAny<IOException>(() => Git("rebase", "main"));

        var merge = GitView.Status(Repo, TestServices.GitRunner).Merge;
        Assert.Equal(MergeKinds.Rebase, merge?.Kind);

        GitConflicts.Abort(Repo, TestServices.GitRunner);
        Assert.Null(GitView.Status(Repo, TestServices.GitRunner).Merge);
        Assert.Equal("feature", Git("branch", "--show-current").Trim());
    }

    [Theory]
    [InlineData("<<<<<<< HEAD\na\n=======\nb\n")] // never closed
    [InlineData("<<<<<<< HEAD\na\n>>>>>>> x\n")] // no middle
    [InlineData("<<<<<<< HEAD\nTitle\n=======\n=======\nb\n>>>>>>> x\n")] // a line like the middle marker: sides can't be told
    public void Broken_markers_are_not_taken_for_a_conflict(string text)
    {
        Assert.Throws<InvalidOperationException>(() => GitConflicts.Parse(text));
    }

    [Fact]
    public void A_file_named_like_a_pattern_stages_only_itself()
    {
        if (OperatingSystem.IsWindows())
        {
            return; // Windows file names can't hold "*"
        }
        Write("a*.css", "one\n");
        Write("abc.css", "one\n");
        Git("add", "-A");
        Git("commit", "-q", "-m", "patterns");
        Git("checkout", "-q", "-b", "feature");
        Write("a*.css", "feature\n");
        Write("abc.css", "feature\n");
        Git("commit", "-q", "-am", "feature");
        Git("checkout", "-q", "main");
        Write("a*.css", "main\n");
        Write("abc.css", "main\n");
        Git("commit", "-q", "-am", "main");
        Assert.ThrowsAny<IOException>(() => Git("merge", "feature"));

        GitConflicts.Resolve(Repo, "a*.css", "both\n", GitConflicts.Read(Repo, "a*.css", MaxBytes, TestServices.GitRunner).Version, TestServices.GitRunner);

        Assert.Contains(GitView.Status(Repo, TestServices.GitRunner).Conflicted, f => f.Path == "abc.css");
    }

    [Fact]
    public void Text_encoded_in_utf8_with_a_mark_keeps_it()
    {
        var mark = new byte[] { 0xEF, 0xBB, 0xBF };
        Conflict();
        var path = Path.Combine(Repo, "a.css");
        File.WriteAllBytes(path, [.. mark, .. File.ReadAllBytes(path)]);
        var file = GitConflicts.Read(Repo, "a.css", MaxBytes, TestServices.GitRunner);

        GitConflicts.Resolve(Repo, "a.css", "one\n", file.Version, TestServices.GitRunner);

        Assert.Equal([.. mark, .. Encoding.UTF8.GetBytes("one\n")], File.ReadAllBytes(path));
    }
}
