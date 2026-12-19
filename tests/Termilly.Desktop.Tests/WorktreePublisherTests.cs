using System.IO;

namespace Termilly.Desktop.Tests;

/// <summary>
/// What a pull request from the done card publishes (WorktreePublisher.cs): the agent's own commits listed, and, when
/// the branch it started from isn't on origin, only those commits put onto origin's branch, so nothing else goes out.
/// </summary>
public sealed class WorktreePublisherTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "termilly-publish-" + Guid.NewGuid().ToString("N"));
    private readonly WorktreeWork _work = new(TestServices.Git);
    private readonly WorktreePublisher _publisher = new(TestServices.Git, TestServices.GitRunner, new WorktreeMerger(TestServices.Git));
    private const string Branch = "agent/fix";
    private const string Local = "bugfix";

    private string Origin => Path.Combine(_root, "origin.git");
    private string Repo => Path.Combine(_root, "repo");
    private string Tree => Path.Combine(_root, "repo.worktrees", "agent-fix");

    public WorktreePublisherTests()
    {
        Directory.CreateDirectory(Repo);
        Git(_root, "init", "-q", "--bare", "-b", "main", Origin);
        Git(Repo, "init", "-q", "-b", "main");
        Git(Repo, "config", "user.name", "Test");
        Git(Repo, "config", "user.email", "test@example.com");
        Commit(Repo, "a.txt", "one\n", "first");
        Git(Repo, "branch", "develop");
        Git(Repo, "remote", "add", "origin", Origin);
        Git(Repo, "push", "-q", "origin", "main", "develop");
        Git(Repo, "fetch", "-q", "origin");
        // A branch of the user's that origin doesn't have, two commits past develop; the agent's worktree starts there.
        Git(Repo, "checkout", "-q", "-b", Local, "develop");
        Commit(Repo, "local.txt", "mine\n", "local one");
        Commit(Repo, "local2.txt", "mine\n", "local two");
        Git(Repo, "checkout", "-q", "main");
        Git(Repo, "worktree", "add", "-q", "-b", Branch, Tree, Local);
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
    public void TheAgentsCommitsAreListedNewestFirst()
    {
        Commit(Tree, "b.txt", "b\n", "Add b");
        Commit(Tree, "c.txt", "c\n", "Add c");
        var commits = _work.Commits(Repo, Branch, Local);
        Assert.Equal(["Add c", "Add b"], commits.Commits.Select(c => c.Subject));
        Assert.Equal((Git(Tree, "rev-parse", "HEAD"), 2), (commits.Commits[0].Hash, commits.Total));
        Assert.Throws<IOException>(() => _work.Commits(Repo, Branch, "--output=x"));
        Assert.Throws<IOException>(() => _work.Commits(Repo, Branch, "main~1"));
    }

    [Fact]
    public void OnlyTheAgentsCommitsGoOntoOriginsBranch()
    {
        Commit(Tree, "b.txt", "b\n", "Add b");
        Commit(Tree, "c.txt", "c\n", "Add c");
        var head = Git(Tree, "rev-parse", "HEAD");
        // A commit made after the dialog showed what goes isn't pushed with it.
        Commit(Tree, "d.txt", "d\n", "Add d, later");
        _publisher.PushOnto(Repo, Branch, Local, "develop", head);
        Git(Tree, "reset", "-q", "--hard", head);
        Assert.Equal(["Add c", "Add b"], Git(Origin, "log", "--format=%s", "develop.." + Branch).Split('\n').Select(l => l.TrimEnd('\r')));
        Assert.Equal("", Git(Origin, "branch", "--list", Local));
        Assert.Equal(head, Git(Tree, "rev-parse", "HEAD"));
        Assert.Equal(2, Git(Repo, "worktree", "list").Split('\n', StringSplitOptions.RemoveEmptyEntries).Length);
    }

    /// <summary>Pushed that way once already: a new commit goes on top of what origin has, not as a second copy of it all.</summary>
    [Fact]
    public void ALaterPushPutsOnlyTheNewCommitsOnOriginsBranch()
    {
        Commit(Tree, "b.txt", "b\n", "Add b");
        _publisher.PushOnto(Repo, Branch, Local, "develop", Git(Tree, "rev-parse", "HEAD"));
        var first = Git(Origin, "rev-parse", Branch);
        Commit(Tree, "c.txt", "c\n", "Add c");
        _publisher.PushOnto(Repo, Branch, Local, "develop", Git(Tree, "rev-parse", "HEAD"));
        Assert.Equal(["Add c"], Git(Origin, "log", "--format=%s", first + ".." + Branch).Split('\n').Select(l => l.TrimEnd('\r')));
    }

    /// <summary>origin's copy of the branch went onto another target: a push onto this one refuses, not builds on it.</summary>
    [Fact]
    public void APushOntoAnotherTargetThanOriginsCopyRefuses()
    {
        Commit(Tree, "b.txt", "b\n", "Add b");
        _publisher.PushOnto(Repo, Branch, Local, "develop", Git(Tree, "rev-parse", "HEAD"));
        var first = Git(Origin, "rev-parse", Branch);
        Commit(Tree, "c.txt", "c\n", "Add c");
        Commit(Repo, "m.txt", "m\n", "main moves on");
        Git(Repo, "push", "-q", "origin", "main");
        Git(Repo, "fetch", "-q", "origin");
        Assert.Throws<IOException>(() => _publisher.PushOnto(Repo, Branch, Local, "main", Git(Tree, "rev-parse", "HEAD")));
        Assert.Equal(first, Git(Origin, "rev-parse", Branch));
    }

    [Fact]
    public void CommitsThatDontApplyOntoOriginsBranchPushNothing()
    {
        Commit(Tree, "local.txt", "mine, changed by the agent\n", "Change local");
        Assert.Throws<IOException>(() => _publisher.PushOnto(Repo, Branch, Local, "develop", Git(Tree, "rev-parse", "HEAD")));
        Assert.Equal("", Git(Origin, "branch", "--list", Branch));
        Assert.Equal(2, Git(Repo, "worktree", "list").Split('\n', StringSplitOptions.RemoveEmptyEntries).Length);
    }

    /// <summary>After the request was merged on GitHub: the base brought up to origin's, checked out here or nowhere.</summary>
    [Fact]
    public void PullingTheBaseBringsItUpToOrigins()
    {
        var other = Path.Combine(_root, "other");
        Git(_root, "clone", "-q", Origin, other);
        Git(other, "config", "user.name", "Test");
        Git(other, "config", "user.email", "test@example.com");
        Git(other, "checkout", "-q", "develop");
        Commit(other, "merged.txt", "merged on GitHub\n", "Merge pull request #1");
        Git(other, "checkout", "-q", "main");
        Commit(other, "m.txt", "m\n", "main moves");
        Git(other, "push", "-q", "origin", "develop", "main");
        _publisher.PullBase(Repo, "develop");
        Assert.Equal(Git(other, "rev-parse", "develop"), Git(Repo, "rev-parse", "refs/heads/develop"));
        _publisher.PullBase(Repo, "main");
        Assert.True(File.Exists(Path.Combine(Repo, "m.txt")));
        Git(Repo, "checkout", "-q", "develop");
        Commit(Repo, "mine.txt", "mine\n", "mine, not on origin");
        Git(Repo, "checkout", "-q", "main");
        Git(other, "checkout", "-q", "develop");
        Commit(other, "theirs.txt", "theirs\n", "theirs");
        Git(other, "push", "-q", "origin", "develop");
        var mine = Git(Repo, "rev-parse", "refs/heads/develop");
        Assert.Throws<IOException>(() => _publisher.PullBase(Repo, "develop"));
        Assert.Equal(mine, Git(Repo, "rev-parse", "refs/heads/develop"));
    }

    /// <summary>A merge on the agent's branch (Update the branch) can't be replayed alone: nothing goes, and it says so.</summary>
    [Fact]
    public void ABranchWithAMergeIsntPutOntoOriginsBranch()
    {
        Commit(Tree, "b.txt", "b\n", "Add b");
        Git(Repo, "checkout", "-q", Local);
        Commit(Repo, "local3.txt", "mine\n", "local three");
        Git(Repo, "checkout", "-q", "main");
        Git(Tree, "merge", "-q", "--no-edit", Local);
        var error = Assert.Throws<IOException>(() => _publisher.PushOnto(Repo, Branch, Local, "develop", Git(Tree, "rev-parse", "HEAD")));
        Assert.Contains("merge", error.Message, StringComparison.OrdinalIgnoreCase);
        Assert.Equal("", Git(Origin, "branch", "--list", Branch));
        Assert.Throws<IOException>(() => _publisher.PushOnto(Repo, Branch, Local, "develop~1", Git(Tree, "rev-parse", "HEAD")));
    }
}
