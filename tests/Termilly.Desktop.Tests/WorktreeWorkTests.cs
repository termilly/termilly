using System.IO;

namespace Termilly.Desktop.Tests;

/// <summary>
/// What an agent's worktree holds for its done card (WorktreeWork.cs): the commits and files on its branch, what isn't
/// committed, whether merging would conflict; and merging it into the repository's branch, and undoing that.
/// </summary>
public sealed class WorktreeWorkTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "termilly-work-" + Guid.NewGuid().ToString("N"));
    private readonly WorktreeWork _work = new(TestServices.Git);
    private const string Branch = "agent/fix";

    private string Repo => Path.Combine(_root, "repo");
    private string Tree => Path.Combine(_root, "repo.worktrees", "agent-fix");

    public WorktreeWorkTests()
    {
        Directory.CreateDirectory(Repo);
        Git(Repo, "init", "-q", "-b", "main");
        Git(Repo, "config", "user.name", "Test");
        Git(Repo, "config", "user.email", "test@example.com");
        Commit(Repo, "a.txt", "one\ntwo\n", "first");
        Git(Repo, "worktree", "add", "-q", "-b", Branch, Tree);
    }

    public void Dispose()
    {
        foreach (var file in Directory.EnumerateFiles(_root, "*", SearchOption.AllDirectories))
        {
            File.SetAttributes(file, FileAttributes.Normal);
        }
        Directory.Delete(_root, recursive: true);
    }

    private static string Git(string folder, params string[] args) => TestServices.Git.Text(folder, args);

    private static void Commit(string folder, string file, string text, string message)
    {
        File.WriteAllText(Path.Combine(folder, file), text);
        Git(folder, "add", file);
        Git(folder, "commit", "-q", "-m", message);
    }

    [Fact]
    public void ANewWorktreeHoldsNothingYet()
    {
        var info = _work.Info(Repo, Tree, Branch);
        Assert.Equal(("main", 0, 0, true), (info.Base, info.Commits, info.Uncommitted, info.Exists));
        Assert.Empty(info.Files);
        Assert.Empty(info.Conflicts!);
    }

    [Fact]
    public void ItsCommitsFilesAndUncommittedChangesAreCounted()
    {
        Commit(Tree, "a.txt", "one\ntwo\nthree\n", "more");
        Commit(Tree, "b.txt", "new\n", "another");
        File.WriteAllText(Path.Combine(Tree, "c.txt"), "not committed");
        var info = _work.Info(Repo, Tree, Branch);
        Assert.Equal((2, 1), (info.Commits, info.Uncommitted));
        Assert.Equal((Git(Repo, "rev-parse", "main"), Git(Tree, "rev-parse", "HEAD")), (info.From, info.Head));
        Assert.Equal([new WorkFile("a.txt", 1, 0), new WorkFile("b.txt", 1, 0)], info.Files);
        Assert.Empty(info.Conflicts!);
    }

    [Fact]
    public void AChangeToTheSameLinesOnBothSidesWouldConflict()
    {
        Commit(Tree, "a.txt", "one\nTWO here\n", "there");
        Commit(Repo, "a.txt", "one\nTWO main\n", "here");
        Assert.Equal(["a.txt"], _work.Info(Repo, Tree, Branch).Conflicts);
    }

    [Fact]
    public void MergingBringsTheBranchIntoTheRepositorysBranchAndUndoTakesItOut()
    {
        Commit(Tree, "b.txt", "new\n", "another");
        var merged = _work.Merge(Repo, Branch, "main");
        Assert.Equal(("main", 1), (merged.Base, merged.Commits));
        Assert.True(File.Exists(Path.Combine(Repo, "b.txt")));
        Assert.Equal(merged.Commit, Git(Repo, "rev-parse", "HEAD"));
        _work.UndoMerge(Repo, merged.Commit, "main");
        Assert.False(File.Exists(Path.Combine(Repo, "b.txt")));
        Assert.Equal("first", Git(Repo, "log", "-1", "--format=%s"));
    }

    [Fact]
    public void AMergeThatConflictsIsRefusedAndLeavesTheRepositoryAsItWas()
    {
        Commit(Tree, "a.txt", "one\nTWO here\n", "there");
        Commit(Repo, "a.txt", "one\nTWO main\n", "here");
        var before = Git(Repo, "rev-parse", "HEAD");
        Assert.Contains("conflict", Assert.Throws<IOException>(() => _work.Merge(Repo, Branch, "main")).Message, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(before, Git(Repo, "rev-parse", "HEAD"));
        Assert.Equal("", Git(Repo, "status", "--porcelain"));
    }

    [Fact]
    public void UndoIsRefusedOnceSomethingCameAfterTheMerge()
    {
        Commit(Tree, "b.txt", "new\n", "another");
        var merged = _work.Merge(Repo, Branch, "main");
        Commit(Repo, "d.txt", "later\n", "later");
        Assert.Throws<IOException>(() => _work.UndoMerge(Repo, merged.Commit, "main"));
        Assert.True(File.Exists(Path.Combine(Repo, "b.txt")));
    }

    [Fact]
    public void AMergeIsRefusedWhenTheRepositoryIsOnAnotherBranchThanTheCardSaid()
    {
        Commit(Tree, "b.txt", "new\n", "another");
        Git(Repo, "switch", "-q", "-c", "release");
        Assert.Contains("release", Assert.Throws<IOException>(() => _work.Merge(Repo, Branch, "main")).Message);
        Assert.False(File.Exists(Path.Combine(Repo, "b.txt")));
    }

    [Fact]
    public void AMergeIsRefusedWhileTheRepositoryIsInAMergeOfItsOwnWhichStays()
    {
        Commit(Tree, "b.txt", "new\n", "another");
        Git(Repo, "switch", "-q", "-c", "side");
        Commit(Repo, "a.txt", "one\nTWO side\n", "side");
        Git(Repo, "switch", "-q", "main");
        Commit(Repo, "a.txt", "one\nTWO main\n", "main");
        Assert.Throws<IOException>(() => Git(Repo, "merge", "side"));
        Assert.Throws<IOException>(() => _work.Merge(Repo, Branch, "main"));
        Assert.True(Worktrees.InMerge(TestServices.Git, Repo), "the user's own merge is still under way");
    }

    [Fact]
    public void AMergeDoesNotOverwriteAnIgnoredFileOfTheUsers()
    {
        Commit(Repo, ".gitignore", ".env\n", "ignore");
        Git(Tree, "merge", "-q", "main");
        File.WriteAllText(Path.Combine(Tree, ".env"), "theirs");
        Git(Tree, "add", "-f", ".env");
        Git(Tree, "commit", "-q", "-m", "track env");
        File.WriteAllText(Path.Combine(Repo, ".env"), "mine");
        Assert.Throws<IOException>(() => _work.Merge(Repo, Branch, "main"));
        Assert.Equal("mine", File.ReadAllText(Path.Combine(Repo, ".env")));
    }

    [Fact]
    public void UndoIsRefusedOnAnotherBranchOnceTheMergeWasPushedOrWithStagedChanges()
    {
        Commit(Tree, "b.txt", "new\n", "another");
        var merged = _work.Merge(Repo, Branch, "main");
        File.WriteAllText(Path.Combine(Repo, "staged.txt"), "staged");
        Git(Repo, "add", "staged.txt");
        Assert.Contains("staged", Assert.Throws<IOException>(() => _work.UndoMerge(Repo, merged.Commit, "main")).Message);
        Git(Repo, "rm", "-q", "--cached", "staged.txt");
        Git(Repo, "switch", "-q", "-c", "other");
        Assert.Throws<IOException>(() => _work.UndoMerge(Repo, merged.Commit, "main"));
        Git(Repo, "switch", "-q", "main");
        var origin = Path.Combine(_root, "origin.git");
        Git(_root, "init", "-q", "--bare", origin);
        Git(Repo, "remote", "add", "origin", origin);
        Git(Repo, "push", "-q", "origin", "main");
        Assert.Contains("pushed", Assert.Throws<IOException>(() => _work.UndoMerge(Repo, merged.Commit, "main")).Message);
        Assert.True(File.Exists(Path.Combine(Repo, "b.txt")));
    }

    [Fact]
    public void UndoKeepsWhatIsNotCommittedInTheRepository()
    {
        Commit(Tree, "b.txt", "new\n", "another");
        var merged = _work.Merge(Repo, Branch, "main");
        File.WriteAllText(Path.Combine(Repo, "mine.txt"), "mine");
        _work.UndoMerge(Repo, merged.Commit, "main");
        Assert.Equal("mine", File.ReadAllText(Path.Combine(Repo, "mine.txt")));
    }
}
