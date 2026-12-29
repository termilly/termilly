using System.IO;

namespace Termilly.Desktop.Tests;

/// <summary>
/// The uncommitted files that came along into a worktree (WorktreeCopies.cs): while they are the same as the
/// repository's own they aren't work, so the done card doesn't count them and the worktree can go with them.
/// </summary>
public sealed class WorktreeCopiesTests : IDisposable
{
    private const string Branch = "agent/fix";
    private readonly string _root = Path.Combine(Path.GetTempPath(), "termilly-copies-" + Guid.NewGuid().ToString("N"));
    private readonly WorktreeWork _work = new(TestServices.Git);
    private readonly Worktrees _worktrees = new(TestServices.Git);
    private readonly string _tree;

    private string Repo => Path.Combine(_root, "repo");

    public WorktreeCopiesTests()
    {
        Directory.CreateDirectory(Repo);
        Git(Repo, "init", "-q", "-b", "main");
        Git(Repo, "config", "user.name", "Test");
        Git(Repo, "config", "user.email", "test@example.com");
        File.WriteAllText(Path.Combine(Repo, "a.txt"), "one\n");
        Git(Repo, "add", "a.txt");
        Git(Repo, "commit", "-q", "-m", "first");
        Write(Repo, "shot č.png", "picture");
        Write(Repo, "mock/ups/one.html", "one");
        Write(Repo, "mock/two.html", "two");
        _tree = _worktrees.Create(Repo, Branch, changesFrom: Repo).Path;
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

    private static void Write(string folder, string file, string text)
    {
        var path = Path.Combine(folder, file);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, text);
    }

    private int Uncommitted => _work.Info(Repo, _tree, Branch).Uncommitted;

    private void AssertOriginalsAreThere()
    {
        Assert.Equal("picture", File.ReadAllText(Path.Combine(Repo, "shot č.png")));
        Assert.Equal("one", File.ReadAllText(Path.Combine(Repo, "mock", "ups", "one.html")));
        Assert.Equal("two", File.ReadAllText(Path.Combine(Repo, "mock", "two.html")));
    }

    [Fact]
    public void FilesThatCameAlongAreNotWork()
    {
        Assert.True(File.Exists(Path.Combine(_tree, "mock", "two.html")));
        Assert.Equal(0, Uncommitted);
        Assert.Equal(0, _work.Info(Repo, _tree, Branch).EditedAt);
        Assert.Equal(0, _worktrees.Status(Repo, _tree, Branch).Changes);
    }

    [Fact]
    public void OneEditedOrNewOrWithoutItsOriginalCounts()
    {
        Write(_tree, "shot č.png", "picturE");
        Assert.Equal(1, Uncommitted);
        Write(_tree, "mock/new.html", "new");
        Assert.Equal(2, Uncommitted);
        Write(_tree, "shot č.png", "picture");
        File.Delete(Path.Combine(_tree, "mock", "new.html"));
        Assert.Equal(0, Uncommitted);
        File.Delete(Path.Combine(Repo, "shot č.png"));
        Assert.Equal(1, Uncommitted);
    }

    [Fact]
    public void ChangesToFilesGitTracksCountAsBefore()
    {
        Write(_tree, "a.txt", "changed\n");
        Write(Repo, "a.txt", "changed\n");
        Assert.Equal(1, Uncommitted);
        Git(_tree, "checkout", "-q", "a.txt");
        Git(_tree, "mv", "a.txt", "b.txt");
        Assert.Equal(1, Uncommitted);
        Git(_tree, "add", "shot č.png");
        Assert.Equal(2, Uncommitted);
    }

    [Fact]
    public void TheWorktreeGoesWithItsCopiesAndTheOriginalsStay()
    {
        _worktrees.Remove(Repo, _tree, Branch, deleteBranch: true, force: false);
        Assert.False(Directory.Exists(_tree));
        AssertOriginalsAreThere();
    }

    [Fact]
    public void WithOtherWorkInItNothingIsRemoved()
    {
        Write(_tree, "mock/new.html", "new");
        Assert.Throws<IOException>(() => _worktrees.Remove(Repo, _tree, Branch, deleteBranch: true, force: false));
        Assert.True(File.Exists(Path.Combine(_tree, "shot č.png")));
        Assert.True(File.Exists(Path.Combine(_tree, "mock", "two.html")));
        AssertOriginalsAreThere();
    }

    /// <summary>A worktree's place that is a link to the repository's folder has the originals themselves in it.</summary>
    [Fact]
    public void TheRepositorysFolderUnderAnotherNameHasNoCopies()
    {
        var link = Path.Combine(_root, "link");
        try
        {
            Directory.CreateSymbolicLink(link, Repo);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return; // This Windows lets only an administrator or developer mode make links.
        }
        WorktreeCopies.Clear(TestServices.Git, link, Repo);
        WorktreeCopies.Clear(TestServices.Git, Repo, Repo);
        AssertOriginalsAreThere();
        Directory.Delete(link);
    }

    [Fact]
    public void AFileSomeoneIsWritingIsNotDeleted()
    {
        var copy = Path.Combine(_tree, "shot č.png");
        using (new FileStream(copy, FileMode.Open, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete))
        {
            Assert.False(new FileCompare().DeleteIfSame(copy, Path.Combine(Repo, "shot č.png")));
        }
        Assert.True(File.Exists(copy));
        Assert.True(new FileCompare().DeleteIfSame(copy, Path.Combine(Repo, "shot č.png")));
        Assert.False(File.Exists(copy));
        AssertOriginalsAreThere();
    }

    /// <summary>A folder linked to the repository's own holds the originals themselves, not copies.</summary>
    [Fact]
    public void AFolderLinkedToTheOriginalsIsNotACopy()
    {
        Directory.Delete(Path.Combine(_tree, "mock"), recursive: true);
        try
        {
            Directory.CreateSymbolicLink(Path.Combine(_tree, "mock"), Path.Combine(Repo, "mock"));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return; // This Windows lets only an administrator or developer mode make links.
        }
        Assert.Equal(1, Uncommitted);
        Assert.Throws<IOException>(() => _worktrees.Remove(Repo, _tree, Branch, deleteBranch: true, force: false));
        AssertOriginalsAreThere();
    }
}
