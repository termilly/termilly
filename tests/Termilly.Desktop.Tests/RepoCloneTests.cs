using System.IO;

namespace Termilly.Desktop.Tests;

/// <summary>
/// A repository for a new workspace (RepoClone.cs): its branches by its address, the clone into a folder, what a
/// folder is to git; and a worktree's branch held against a branch other than the folder's, and renamed.
/// </summary>
public sealed class RepoCloneTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "termilly-clone-" + Guid.NewGuid().ToString("N"));
    private readonly RepoClone _repos = new(TestServices.Runner, TestServices.Git);

    private string Source => Path.Combine(_root, "source");

    public RepoCloneTests()
    {
        Directory.CreateDirectory(Source);
        Git(Source, "init", "-q", "-b", "main");
        Git(Source, "config", "user.name", "Test");
        Git(Source, "config", "user.email", "test@example.com");
        File.WriteAllText(Path.Combine(Source, "a.txt"), "one\n");
        Git(Source, "add", "a.txt");
        Git(Source, "commit", "-q", "-m", "first");
        Git(Source, "branch", "develop");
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

    [Fact]
    public void AnAddressSaysItsBranchesAndTheOneCheckedOut()
    {
        var found = _repos.Branches(Source);
        Assert.Equal("main", found.Default);
        Assert.Equal(["develop", "main"], found.Branches.Order());
    }

    [Fact]
    public void ListRemoteLinesAreRead()
    {
        var found = RepoClone.Parse("ref: refs/heads/trunk\tHEAD\nabc\tHEAD\nabc\trefs/heads/trunk\r\ndef\trefs/heads/fix/login\n");
        Assert.Equal("trunk", found.Default);
        Assert.Equal(["trunk", "fix/login"], found.Branches);
    }

    [Fact]
    public void AnAddressThatIsNoRepositoryOrAnOptionIsRefused()
    {
        Assert.Throws<IOException>(() => _repos.Branches(Path.Combine(_root, "nothing")));
        Assert.Throws<IOException>(() => _repos.Branches("--upload-pack=calc"));
        Assert.Throws<IOException>(() => _repos.Branches("  "));
    }

    [Fact]
    public async Task ARepositoryIsClonedIntoAFolder()
    {
        var into = Path.Combine(_root, "copy");
        Assert.Equal(into, await _repos.CloneAsync(Source, into));
        Assert.True(File.Exists(Path.Combine(into, "a.txt")));
        var folder = _repos.Folder(into);
        Assert.True(folder.IsRepo);
        Assert.Equal("main", folder.Current);
    }

    [Fact]
    public async Task ACloneThatFailsLeavesNothingAndAFolderWithFilesIsRefused()
    {
        var into = Path.Combine(_root, "copy");
        var failed = await Assert.ThrowsAsync<IOException>(() => _repos.CloneAsync(Path.Combine(_root, "nothing"), into));
        Assert.False(Directory.Exists(into));
        // The reason is git's error, not its first line of progress.
        Assert.DoesNotContain("Cloning into", failed.Message, StringComparison.Ordinal);
        await Assert.ThrowsAsync<IOException>(() => _repos.CloneAsync(Source, Source));
        await Assert.ThrowsAsync<IOException>(() => _repos.CloneAsync(Source, "relative"));
        Assert.True(File.Exists(Path.Combine(Source, "a.txt")));
    }

    [Fact]
    public async Task AShallowCloneGetsOnlyTheLastCommitsAndSaysHowFarItGot()
    {
        File.WriteAllText(Path.Combine(Source, "a.txt"), "two\n");
        Git(Source, "commit", "-q", "-am", "second");
        var lines = new List<string>();
        // A local path clones without the pack protocol, which ignores --depth: file:// goes through it.
        var copy = await _repos.CloneAsync(new Uri(Source).AbsoluteUri, Path.Combine(_root, "copy"), new CloneDepth(1), lines.Add);
        Assert.Equal("1", Git(copy, "rev-list", "--count", "HEAD").Trim());
        Assert.Contains(lines, l => l.StartsWith("Cloning into", StringComparison.Ordinal));
    }

    [Fact]
    public void TheDepthGoesBeforeTheAddressAndIsOneCommitAtLeast()
    {
        Assert.Equal(["clone", "--progress", "--depth", "50", "--", "url", "dir"], RepoClone.CloneArguments("url", "dir", new CloneDepth(50)));
        Assert.Equal(["clone", "--progress", "--", "url", "dir"], RepoClone.CloneArguments("url", "dir", null));
        Assert.Throws<IOException>(() => new CloneDepth(0));
        Assert.Null(CloneDepth.From(null));
    }

    [Fact]
    public void GitsProgressIsCutIntoWholeLines()
    {
        var lines = new List<string>();
        var progress = new ProgressLines(lines.Add);
        progress.Add("Cloning into 'x'...\nReceiving objects:  10% (1/");
        progress.Add("10)\rReceiving objects:  20% (2/10)\r\n  \r");
        Assert.Equal(["Cloning into 'x'...", "Receiving objects:  10% (1/10)", "Receiving objects:  20% (2/10)"], lines);
        // A line that never ends is kept only up to its limit.
        progress.Add(new string('x', ProgressLines.MaxLine * 3));
        progress.Add("\n");
        Assert.Equal(ProgressLines.MaxLine, lines[^1].Length);
    }

    [Fact]
    public void AFolderWithFilesIsTakenAndAnEmptyOrMissingOneIsNot()
    {
        Assert.True(RepoClone.Taken(Source));
        Assert.False(RepoClone.Taken(Path.Combine(_root, "nothing")));
        Directory.CreateDirectory(Path.Combine(_root, "empty"));
        Assert.False(RepoClone.Taken(Path.Combine(_root, "empty")));
        Assert.False(RepoClone.Taken("relative"));
    }

    [Fact]
    public void AFolderSaysWhetherItIsARepositoryAndItsBranches()
    {
        var folder = _repos.Folder(Source);
        Assert.Equal((true, "main"), (folder.IsRepo, folder.Current));
        Assert.Equal(["develop", "main"], folder.Branches.Order());
        Assert.False(_repos.Folder(_root).IsRepo);
        Assert.False(_repos.Folder(Path.Combine(_root, "nothing")).IsRepo);
    }

    [Fact]
    public void AWorktreeStartsFromAndIsHeldAgainstTheBranchNamed()
    {
        Git(Source, "switch", "-q", "develop");
        File.WriteAllText(Path.Combine(Source, "b.txt"), "only on develop\n");
        Git(Source, "add", "b.txt");
        Git(Source, "commit", "-q", "-m", "second");
        Git(Source, "switch", "-q", "main");
        var worktrees = new Worktrees(TestServices.Git);
        var made = worktrees.Create(Source, "agent/task", "develop");
        Assert.True(File.Exists(Path.Combine(made.Path, "b.txt")));
        // Against develop it holds nothing; against main (the folder's branch) it is develop's commit ahead.
        var work = new WorktreeWork(TestServices.Git);
        Assert.Equal(("develop", 0), (work.Info(made.Repo, made.Path, made.Branch, "develop").Base, work.Info(made.Repo, made.Path, made.Branch, "develop").Commits));
        Assert.Equal(("main", 1), (work.Info(made.Repo, made.Path, made.Branch).Base, work.Info(made.Repo, made.Path, made.Branch).Commits));
        Assert.Equal("develop", worktrees.Status(made.Repo, made.Path, made.Branch, "develop").Base);
    }

    [Fact]
    public async Task InAFreshCloneAWorktreeStartsFromOriginsBranch()
    {
        // The clone has only main as its own branch: develop is origin's.
        var copy = await _repos.CloneAsync(Source, Path.Combine(_root, "copy"));
        var worktrees = new Worktrees(TestServices.Git);
        var made = worktrees.Create(copy, "agent/task", "develop");
        var work = new WorktreeWork(TestServices.Git).Info(made.Repo, made.Path, made.Branch, "develop");
        Assert.Equal(("origin/develop", 0), (work.Base, work.Commits));
        Assert.Equal("origin/develop", worktrees.Status(made.Repo, made.Path, made.Branch, "develop").Base);
    }

    [Fact]
    public void AWorktreesBranchIsRenamedAndItsFolderStays()
    {
        var worktrees = new Worktrees(TestServices.Git);
        var made = worktrees.Create(Source, "agent/task");
        Assert.Equal("agent/fix-the-login", worktrees.Rename(made.Repo, made.Branch, "agent/fix the login"));
        Assert.Equal("agent/fix-the-login", Git(made.Path, "branch", "--show-current"));
        Assert.True(Directory.Exists(made.Path));
        // A name another branch has is refused, and the branch keeps its own.
        Assert.Throws<IOException>(() => worktrees.Rename(made.Repo, "agent/fix-the-login", "develop"));
        Assert.Equal("agent/fix-the-login", Git(made.Path, "branch", "--show-current"));
        // Pushed, origin knows it by its name.
        Git(made.Repo, "update-ref", "refs/remotes/origin/agent/fix-the-login", "agent/fix-the-login");
        Assert.Throws<IOException>(() => worktrees.Rename(made.Repo, "agent/fix-the-login", "agent/login"));
        Assert.Equal("agent/fix-the-login", Git(made.Path, "branch", "--show-current"));
    }
}
