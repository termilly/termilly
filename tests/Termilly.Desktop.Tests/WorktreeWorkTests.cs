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
    private readonly WorktreeMerger _merger = new(TestServices.Git);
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

    /// <summary>git status leaves ignored files out: a .env made in the worktree is still someone's, and is counted.</summary>
    [Fact]
    public void IgnoredFilesInTheWorktreeAreCounted()
    {
        Commit(Repo, ".gitignore", ".env\nlocal.json\nsecrets/\n", "ignore");
        Git(Tree, "merge", "-q", "main");
        File.WriteAllText(Path.Combine(Tree, ".env"), "secret");
        Directory.CreateDirectory(Path.Combine(Tree, "sub"));
        File.WriteAllText(Path.Combine(Tree, "sub", "local.json"), "{}");
        Directory.CreateDirectory(Path.Combine(Tree, "secrets", "keys"));
        File.WriteAllText(Path.Combine(Tree, "secrets", "keys", "local.key"), "key");
        var info = _work.Info(Repo, Tree, Branch, ignored: true);
        Assert.Equal((0, 3), (info.Uncommitted, info.Ignored));
        Assert.Equal(0, _work.Info(Repo, Tree, Branch).Ignored);
    }

    /// <summary>Build output folders are nobody's work, and a copy the same as the repository's (.worktreeinclude) loses nothing.</summary>
    [Fact]
    public void BuildFoldersAndCopiesOfTheRepositorysFilesAreNotCounted()
    {
        Commit(Repo, ".gitignore", ".env\nbin/\nconfig/\nnode_modules/\n", "ignore");
        Git(Tree, "merge", "-q", "main");
        Directory.CreateDirectory(Path.Combine(Tree, "bin"));
        File.WriteAllText(Path.Combine(Tree, "bin", "app.dll"), "built");
        Directory.CreateDirectory(Path.Combine(Tree, "config", "node_modules"));
        File.WriteAllText(Path.Combine(Tree, "config", "node_modules", "x.js"), "built");
        File.WriteAllText(Path.Combine(Repo, ".env"), "same");
        File.WriteAllText(Path.Combine(Tree, ".env"), "same");
        Assert.Equal(0, _work.Info(Repo, Tree, Branch, ignored: true).Ignored);
        File.WriteAllText(Path.Combine(Tree, ".env"), "edited");
        Assert.Equal(1, _work.Info(Repo, Tree, Branch, ignored: true).Ignored);
    }

    /// <summary>A link is someone's whatever it points at: the repository's .env linked to the worktree's is not a copy of it.</summary>
    [Fact]
    public void ALinkedFileCountsEvenWhenItReadsTheSame()
    {
        Commit(Repo, ".gitignore", ".env\n", "ignore");
        Git(Tree, "merge", "-q", "main");
        File.WriteAllText(Path.Combine(Tree, ".env"), "only copy");
        try
        {
            File.CreateSymbolicLink(Path.Combine(Repo, ".env"), Path.Combine(Tree, ".env"));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return; // This Windows lets only an administrator or developer mode make links.
        }
        Assert.Equal(1, _work.Info(Repo, Tree, Branch, ignored: true).Ignored);
    }

    /// <summary>When its uncommitted files were last edited, so the same file edited again counts as new work.</summary>
    [Fact]
    public void UncommittedFilesSayWhenTheyWereLastEdited()
    {
        Assert.Equal(0, _work.Info(Repo, Tree, Branch).EditedAt);
        var (tracked, added) = (Path.Combine(Tree, "a.txt"), Path.Combine(Tree, "new", "č d.txt"));
        Directory.CreateDirectory(Path.GetDirectoryName(added)!);
        File.WriteAllText(added, "x");
        File.WriteAllText(tracked, "changed\n");
        var at = new DateTimeOffset(2026, 1, 2, 3, 4, 5, TimeSpan.Zero);
        File.SetLastWriteTimeUtc(tracked, at.UtcDateTime);
        File.SetLastWriteTimeUtc(added, at.UtcDateTime.AddMinutes(1));
        Assert.Equal(at.AddMinutes(1).ToUnixTimeMilliseconds(), _work.Info(Repo, Tree, Branch).EditedAt);
        File.SetLastWriteTimeUtc(tracked, at.UtcDateTime.AddMinutes(2));
        Assert.Equal(at.AddMinutes(2).ToUnixTimeMilliseconds(), _work.Info(Repo, Tree, Branch).EditedAt);
    }

    /// <summary>
    /// Whether a remote has the base (pushing the branch would publish only the agent's commits), and how many commits
    /// the base has that the branch doesn't (the card's Update the branch).
    /// </summary>
    [Fact]
    public void TheBaseSaysWhetherARemoteHasItAndHowFarItMovedOn()
    {
        var info = _work.Info(Repo, Tree, Branch);
        Assert.Equal((false, 0), (info.BaseOnRemote, info.Behind));
        Commit(Repo, "b.txt", "new\n", "on main");
        Commit(Repo, "c.txt", "new\n", "on main again");
        Git(Repo, "update-ref", "refs/remotes/origin/main", "main~1");
        info = _work.Info(Repo, Tree, Branch);
        Assert.Equal((true, 2, 1), (info.BaseOnRemote, info.Behind, info.Ahead));
        Git(Repo, "update-ref", "refs/remotes/origin/other", "main");
        Git(Repo, "update-ref", "-d", "refs/remotes/origin/main");
        Assert.False(_work.Info(Repo, Tree, Branch).BaseOnRemote);
    }

    /// <summary>Update the branch: the base's new commits merged into it in its worktree; one that conflicts is left to the agent, as it was.</summary>
    [Fact]
    public void UpdatingTheBranchBringsInTheBaseUnlessItConflicts()
    {
        Commit(Tree, "b.txt", "mine\n", "mine");
        Commit(Repo, "c.txt", "theirs\n", "theirs");
        Assert.True(_merger.Update(Tree, "main"));
        Assert.True(File.Exists(Path.Combine(Tree, "c.txt")));
        Assert.Equal(0, _work.Info(Repo, Tree, Branch).Behind);
        Commit(Tree, "a.txt", "one\nTWO here\n", "there");
        Commit(Repo, "a.txt", "one\nTWO main\n", "here");
        var before = Git(Tree, "rev-parse", "HEAD");
        Assert.False(_merger.Update(Tree, "main"));
        Assert.Equal(before, Git(Tree, "rev-parse", "HEAD"));
        Assert.Equal("", Git(Tree, "status", "--porcelain"));
    }

    /// <summary>Resolve in Git: the conflicting merge is left in the worktree for the Git window, and asked again it stays.</summary>
    [Fact]
    public void UpdatingToResolveLeavesTheConflictsInTheWorktree()
    {
        Commit(Tree, "a.txt", "one\nTWO here\n", "there");
        Commit(Repo, "a.txt", "one\nTWO main\n", "here");
        Assert.False(_merger.Update(Tree, "main", keepConflicts: true));
        Assert.Equal("a.txt", Git(Tree, "diff", "--name-only", "--diff-filter=U"));
        Assert.False(_merger.Update(Tree, "main", keepConflicts: true));
        Assert.Equal("a.txt", Git(Tree, "diff", "--name-only", "--diff-filter=U"));
        Assert.True(_work.Info(Repo, Tree, Branch).Merging);
        Git(Tree, "merge", "--abort");
        Assert.False(_work.Info(Repo, Tree, Branch).Merging);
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
        var merged = Merge("main");
        Assert.Equal(("main", 1), (merged.Base, merged.Commits));
        Assert.True(File.Exists(Path.Combine(Repo, "b.txt")));
        Assert.Equal(merged.Commit, Git(Repo, "rev-parse", "HEAD"));
        Undo(merged);
        Assert.False(File.Exists(Path.Combine(Repo, "b.txt")));
        Assert.Equal("first", Git(Repo, "log", "-1", "--format=%s"));
    }

    [Fact]
    public void AMergeOverTheUsersUncommittedChangesIsRefusedAndNamesTheFile()
    {
        Commit(Tree, "a.txt", "one\ntwo\nthree\n", "there");
        Commit(Tree, "b.txt", "new\n", "another");
        File.WriteAllText(Path.Combine(Repo, "a.txt"), "mine\n");
        var before = Git(Repo, "rev-parse", "HEAD");

        var said = Assert.Throws<UncommittedInTheWayException>(() => Merge("main")).Message;

        Assert.Equal("a.txt has changes that aren't committed in the repository's folder, and the merge changes it too. Nothing was merged.", said);
        Assert.Equal(before, Git(Repo, "rev-parse", "HEAD"));
        Assert.Equal("mine\n", File.ReadAllText(Path.Combine(Repo, "a.txt")));
        Assert.False(File.Exists(Path.Combine(Repo, "b.txt")));
    }

    [Fact]
    public void UncommittedChangesToFilesTheMergeLeavesAloneAreNotInItsWay()
    {
        Commit(Repo, "mine.txt", "one\n", "mine");
        Commit(Tree, "b.txt", "new\n", "another");
        File.WriteAllText(Path.Combine(Repo, "mine.txt"), "edited\n");

        Merge("main");

        Assert.True(File.Exists(Path.Combine(Repo, "b.txt")));
        Assert.Equal("edited\n", File.ReadAllText(Path.Combine(Repo, "mine.txt")));
    }

    /// <summary>git refuses any real merge while something is staged, even files the branch leaves alone: it's done beside the folder then.</summary>
    [Theory]
    [InlineData(SettingValues.MergeKind.Merge)]
    [InlineData(SettingValues.MergeKind.Squash)]
    [InlineData(SettingValues.MergeKind.Rebase)]
    public void StagedChangesToOtherFilesStayStagedAndOutOfTheMerge(string kind)
    {
        Commit(Repo, "gone.txt", "old\nlines\nof\ntext\n", "gone");
        Commit(Tree, "b.txt", "new\n", "another");
        Git(Repo, "rm", "-q", "gone.txt");

        var merged = Merge("main", kind);

        Assert.Equal(merged.Commit, Git(Repo, "rev-parse", "main"));
        Assert.True(File.Exists(Path.Combine(Repo, "b.txt")));
        Assert.Equal("D  gone.txt", Git(Repo, "status", "--porcelain"));
        Assert.Contains("gone.txt", Git(Repo, "ls-tree", "--name-only", "main"), StringComparison.Ordinal);
        Assert.Equal(2, Git(Repo, "worktree", "list").Split('\n').Length);
    }

    /// <summary>A rename git sees in the user's changes still names the file it took away.</summary>
    [Fact]
    public void AFileTheUserRenamedIsInTheWayOfAMergeThatChangesIt()
    {
        Commit(Tree, "a.txt", "one\ntwo\nthree\n", "there");
        Git(Repo, "mv", "a.txt", "renamed.txt");

        var said = Assert.Throws<UncommittedInTheWayException>(() => Merge("main"));

        Assert.Equal(["a.txt"], said.Files);
        Assert.Equal("R  a.txt -> renamed.txt", Git(Repo, "status", "--porcelain"));
    }

    private static string Lines(string first, string last) => $"{first}\n2\n3\n4\n5\n6\n7\n8\n{last}\n";

    /// <summary>The same file changed at both ends: by the branch at the top, by the user (not committed) at the bottom.</summary>
    private void BothChange(string top, string bottom)
    {
        Commit(Repo, "long.txt", Lines("1", "9"), "long");
        Git(Tree, "merge", "-q", "main");
        Commit(Tree, "long.txt", Lines(top, "9"), "top");
        File.WriteAllText(Path.Combine(Repo, "long.txt"), Lines("1", bottom));
    }

    [Theory]
    [InlineData(SettingValues.MergeKind.Merge)]
    [InlineData(SettingValues.MergeKind.Squash)]
    [InlineData(SettingValues.MergeKind.Rebase)]
    public void ChangesInTheWayAreStashedForTheMergeAndPutBack(string kind)
    {
        BothChange("ONE", "NINE");
        File.WriteAllText(Path.Combine(Repo, "staged.txt"), "mine\n");
        Git(Repo, "add", "staged.txt");
        Assert.True(Assert.Throws<UncommittedInTheWayException>(() => Merge("main", kind)).CanStash);

        var merged = Merge("main", kind, stash: true);

        Assert.Equal(merged.Commit, Git(Repo, "rev-parse", "HEAD"));
        Assert.Equal(Lines("ONE", "9").TrimEnd(), Git(Repo, "show", "HEAD:long.txt").TrimEnd());
        Assert.Equal(Lines("ONE", "NINE"), File.ReadAllText(Path.Combine(Repo, "long.txt")).ReplaceLineEndings("\n"));
        Assert.Contains("A  staged.txt", Git(Repo, "status", "--porcelain"), StringComparison.Ordinal);
        Assert.Equal("", Git(Repo, "stash", "list"));
    }

    [Theory]
    [InlineData(SettingValues.MergeKind.Merge)]
    [InlineData(SettingValues.MergeKind.Squash)]
    [InlineData(SettingValues.MergeKind.Rebase)]
    public void ChangesInTheWayAreCommittedForTheMergeAndNoOthers(string kind)
    {
        BothChange("ONE", "NINE");
        File.WriteAllText(Path.Combine(Repo, "a.txt"), "edited\n");
        File.WriteAllText(Path.Combine(Repo, "staged.txt"), "mine\n");
        Git(Repo, "add", "staged.txt");

        var merged = _merger.CommitAndMerge(Repo, Tree, Branch, "main", kind, null, "Mine first");

        Assert.Equal("Mine first", Git(Repo, "log", "-1", "--format=%s", merged.Before));
        Assert.Equal("long.txt", Git(Repo, "show", "--format=", "--name-only", merged.Before));
        Assert.Equal(Lines("ONE", "NINE").TrimEnd(), Git(Repo, "show", "HEAD:long.txt").TrimEnd());
        Assert.Equal("edited\n", File.ReadAllText(Path.Combine(Repo, "a.txt")));
        Assert.Contains("A  staged.txt", Git(Repo, "status", "--porcelain"), StringComparison.Ordinal);
    }

    [Fact]
    public void CommittedChangesThatConflictStayCommittedAndNothingIsMerged()
    {
        BothChange("ONE", "9");
        File.WriteAllText(Path.Combine(Repo, "long.txt"), Lines("MINE", "9"));

        var said = Assert.Throws<IOException>(() => _merger.CommitAndMerge(Repo, Tree, Branch, "main", SettingValues.MergeKind.Merge, null, "Mine first")).Message;

        Assert.StartsWith("Your changes are committed. ", said, StringComparison.Ordinal);
        Assert.Equal("Mine first", Git(Repo, "log", "-1", "--format=%s"));
        Assert.Equal("", Git(Repo, "status", "--porcelain"));
        Assert.Equal(["long.txt"], _work.Info(Repo, Tree, Branch).Conflicts);
    }

    /// <summary>A name git would read as a pattern commits that file, not those it matches.</summary>
    [Fact]
    public void AFileNamedLikeAPatternIsCommittedAlone()
    {
        Commit(Repo, "[ab].txt", "one\n", "pattern");
        Git(Tree, "merge", "-q", "main");
        Commit(Tree, "[ab].txt", "one\ntwo\n", "there");
        File.WriteAllText(Path.Combine(Repo, "[ab].txt"), "one\ntwo\n");
        File.WriteAllText(Path.Combine(Repo, "a.txt"), "mine\n");

        _merger.CommitAndMerge(Repo, Tree, Branch, "main", SettingValues.MergeKind.Merge, null, "Mine first");

        Assert.Equal("mine\n", File.ReadAllText(Path.Combine(Repo, "a.txt")));
        Assert.Contains("a.txt", Git(Repo, "diff", "--name-only"), StringComparison.Ordinal);
    }

    [Fact]
    public void ChangesThatWouldNotFitBackAreNeverStashed()
    {
        BothChange("ONE", "9");
        File.WriteAllText(Path.Combine(Repo, "long.txt"), Lines("MINE", "9"));
        var before = Git(Repo, "rev-parse", "HEAD");

        var said = Assert.Throws<UncommittedInTheWayException>(() => Merge("main", stash: true));

        Assert.False(said.CanStash);
        Assert.Equal(["long.txt"], said.Files);
        Assert.Equal(before, Git(Repo, "rev-parse", "HEAD"));
        Assert.Equal(Lines("MINE", "9"), File.ReadAllText(Path.Combine(Repo, "long.txt")));
        Assert.Equal("", Git(Repo, "stash", "list"));
    }

    /// <summary>git leaves a file staged as deleted and made again out of a stash, and overwrites it: never stashed.</summary>
    [Theory]
    [InlineData("again.txt")]
    [InlineData("ponovo-š.txt")]
    public void AFileDeletedAndMadeAgainIsNotLostToTheStash(string name)
    {
        Commit(Repo, name, "old\n", "again");
        BothChange("ONE", "NINE");
        Git(Repo, "rm", "-q", name);
        File.WriteAllText(Path.Combine(Repo, name), "new, mine\n");

        Assert.False(Assert.Throws<UncommittedInTheWayException>(() => Merge("main", stash: true)).CanStash);

        Assert.Equal("new, mine\n", File.ReadAllText(Path.Combine(Repo, name)));
        Assert.Equal("", Git(Repo, "stash", "list"));
    }

    [Fact]
    public void AStashOfTheUsersOwnStaysWhereItIs()
    {
        BothChange("ONE", "NINE");
        File.WriteAllText(Path.Combine(Repo, "a.txt"), "earlier\n");
        Git(Repo, "stash", "push", "-q", "-m", "earlier", "--", "a.txt");

        Merge("main", stash: true);

        Assert.EndsWith("earlier", Git(Repo, "stash", "list"), StringComparison.Ordinal);
        Assert.Equal(Lines("ONE", "NINE"), File.ReadAllText(Path.Combine(Repo, "long.txt")).ReplaceLineEndings("\n"));
    }

    /// <summary>git can't stash a file added with --intent-to-add: said on the card, with nothing touched.</summary>
    [Fact]
    public void ChangesGitCannotStashAreLeftAsTheyAre()
    {
        BothChange("ONE", "NINE");
        File.WriteAllText(Path.Combine(Repo, "later.txt"), "mine\n");
        Git(Repo, "add", "--intent-to-add", "later.txt");
        var status = Git(Repo, "status", "--porcelain");

        Assert.False(Assert.Throws<UncommittedInTheWayException>(() => Merge("main", stash: true)).CanStash);

        Assert.Equal(status, Git(Repo, "status", "--porcelain"));
        Assert.Equal(Lines("1", "NINE"), File.ReadAllText(Path.Combine(Repo, "long.txt")));
    }

    [Fact]
    public void AMergeThatConflictsIsRefusedAndLeavesTheRepositoryAsItWas()
    {
        Commit(Tree, "a.txt", "one\nTWO here\n", "there");
        Commit(Repo, "a.txt", "one\nTWO main\n", "here");
        var before = Git(Repo, "rev-parse", "HEAD");
        Assert.Contains("conflict", Assert.Throws<IOException>(() => Merge("main")).Message, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(before, Git(Repo, "rev-parse", "HEAD"));
        Assert.Equal("", Git(Repo, "status", "--porcelain"));
    }

    [Fact]
    public void UndoIsRefusedOnceSomethingCameAfterTheMerge()
    {
        Commit(Tree, "b.txt", "new\n", "another");
        var merged = Merge("main");
        Commit(Repo, "d.txt", "later\n", "later");
        Assert.Throws<IOException>(() => Undo(merged));
        Assert.True(File.Exists(Path.Combine(Repo, "b.txt")));
    }

    private MergedWork Merge(string into, string kind = SettingValues.MergeKind.Merge, string? message = null, bool stash = false) =>
        _merger.Merge(Repo, Tree, Branch, into, kind, message, stash);

    private void Undo(MergedWork merged) => _merger.Undo(Repo, merged.Commit, merged.Base, merged.Before);

    /// <summary>Into a branch the folder isn't on: done in a worktree made for it, and the folder isn't touched.</summary>
    [Fact]
    public void AMergeIntoABranchCheckedOutNowhereLeavesTheFolderAlone()
    {
        Commit(Tree, "b.txt", "new\n", "another");
        Git(Repo, "switch", "-q", "-c", "release");
        var merged = Merge("main");
        Assert.Equal(MergePlaces.Aside, merged.Place);
        Assert.False(File.Exists(Path.Combine(Repo, "b.txt")));
        Assert.Equal("release", Git(Repo, "branch", "--show-current"));
        Assert.Equal(merged.Commit, Git(Repo, "rev-parse", "main"));
        Assert.Equal(2, Git(Repo, "worktree", "list").Split('\n').Length);
        Undo(merged);
        Assert.Equal(merged.Before, Git(Repo, "rev-parse", "main"));
    }

    /// <summary>A squash that conflicts, or one in the way of the user's own changes, leaves the folder as it was, staged changes too.</summary>
    [Fact]
    public void ASquashThatCantBeDoneLeavesTheFolderAsItWas()
    {
        Commit(Tree, "a.txt", "one\nTWO here\n", "there");
        Commit(Repo, "a.txt", "one\nTWO main\n", "here");
        var before = Git(Repo, "rev-parse", "HEAD");
        Assert.Contains("conflict", Assert.Throws<IOException>(() => Merge("main", SettingValues.MergeKind.Squash)).Message, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(before, Git(Repo, "rev-parse", "HEAD"));
        Assert.Equal("", Git(Repo, "status", "--porcelain"));
        File.WriteAllText(Path.Combine(Repo, "staged.txt"), "mine");
        Git(Repo, "add", "staged.txt");
        Assert.Throws<IOException>(() => Merge("main", SettingValues.MergeKind.Squash));
        Assert.Equal("A  staged.txt", Git(Repo, "status", "--porcelain"));
        Git(Repo, "reset", "-q");
        File.Delete(Path.Combine(Repo, "staged.txt"));
        File.WriteAllText(Path.Combine(Repo, "a.txt"), "edited by me\n");
        Assert.Throws<UncommittedInTheWayException>(() => Merge("main", SettingValues.MergeKind.Squash));
        Assert.Equal("edited by me", File.ReadAllText(Path.Combine(Repo, "a.txt")).TrimEnd());
    }

    /// <summary>A commit hook that says no: the squash it stopped leaves nothing staged in the user's folder.</summary>
    [Fact]
    public void ASquashWhoseCommitFailsLeavesNothingStaged()
    {
        Commit(Tree, "b.txt", "new\n", "one");
        var hooks = Path.Combine(_root, "hooks");
        Directory.CreateDirectory(hooks);
        File.WriteAllText(Path.Combine(hooks, "pre-commit"), "#!/bin/sh\nexit 1\n");
        if (!OperatingSystem.IsWindows())
        {
            File.SetUnixFileMode(Path.Combine(hooks, "pre-commit"), UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        }
        Git(Repo, "config", "core.hooksPath", hooks);
        var before = Git(Repo, "rev-parse", "HEAD");
        Assert.Throws<IOException>(() => Merge("main", SettingValues.MergeKind.Squash));
        Assert.Equal(before, Git(Repo, "rev-parse", "HEAD"));
        Assert.Equal("", Git(Repo, "status", "--porcelain"));
    }

    /// <summary>Files left in conflict by the user's own cherry-pick or rebase stay theirs: nothing starts over them.</summary>
    [Fact]
    public void AMergeLeavesTheUsersOwnConflictAlone()
    {
        Commit(Tree, "b.txt", "new\n", "one");
        Git(Repo, "checkout", "-q", "-b", "side");
        Commit(Repo, "a.txt", "one\nSIDE\n", "side");
        Git(Repo, "checkout", "-q", "main");
        Commit(Repo, "a.txt", "one\nMAIN\n", "main");
        Assert.False(TestServices.Git.Result(Repo, "cherry-pick", "side").Succeeded);
        Assert.Throws<IOException>(() => Merge("main"));
        Assert.NotEqual("", Git(Repo, "ls-files", "--unmerged"));
        File.WriteAllText(Path.Combine(Repo, "a.txt"), "one\nBOTH\n");
        Git(Repo, "add", "a.txt");
        Assert.Throws<IOException>(() => Merge("main"));
        Assert.Throws<IOException>(() => Merge("main", SettingValues.MergeKind.Rebase));
        Assert.Equal(Git(Tree, "rev-parse", "HEAD"), Git(Repo, "rev-parse", Branch + "^{commit}"));
        Assert.Equal("1", Git(Repo, "rev-list", "--count", "main.." + Branch));
    }

    /// <summary>Update the branch leaves a merge the user has going in the worktree as it is.</summary>
    [Fact]
    public void UpdateLeavesTheUsersOwnMergeAlone()
    {
        Commit(Tree, "a.txt", "one\nTWO here\n", "there");
        Commit(Repo, "a.txt", "one\nTWO main\n", "here");
        Assert.False(TestServices.Git.Result(Tree, "merge", "main").Succeeded);
        Assert.Throws<IOException>(() => _merger.Update(Tree, "main"));
        Assert.True(Worktrees.InMerge(TestServices.Git, Tree));
    }

    /// <summary>The worktree switched to another branch: a rebase there would rewrite the wrong one.</summary>
    [Fact]
    public void ARebaseIsRefusedWhenTheWorktreeIsOnAnotherBranch()
    {
        Commit(Tree, "b.txt", "new\n", "one");
        Git(Tree, "checkout", "-q", "-b", "other");
        Commit(Tree, "c.txt", "other\n", "other");
        var main = Git(Repo, "rev-parse", "main");
        Assert.Throws<IOException>(() => Merge("main", SettingValues.MergeKind.Rebase));
        Assert.Equal(main, Git(Repo, "rev-parse", "main"));
    }

    /// <summary>A tag named like a branch is never what a merge or undo means.</summary>
    [Fact]
    public void ATagNamedLikeABranchIsNotMerged()
    {
        Commit(Tree, "b.txt", "new\n", "one");
        Git(Repo, "tag", Branch, "main");
        Git(Repo, "tag", "develop", "main");
        Git(Repo, "branch", "develop", "main");
        var merged = Merge("main");
        Assert.True(File.Exists(Path.Combine(Repo, "b.txt")));
        Assert.Equal(1, merged.Commits);
        Assert.Throws<IOException>(() => _merger.Undo(Repo, merged.Commit, merged.Base, "--hard"));
        Commit(Tree, "later.txt", "later\n", "after the merge");
        Assert.Throws<IOException>(() => _merger.Undo(Repo, merged.Commit, merged.Base, Git(Tree, "rev-parse", "HEAD")));
        Undo(merged);
        Assert.False(File.Exists(Path.Combine(Repo, "b.txt")));
    }

    [Fact]
    public void SquashMakesOneCommitNamedAfterTheTask()
    {
        Commit(Tree, "b.txt", "new\n", "one");
        Commit(Tree, "c.txt", "new\n", "two");
        var merged = Merge("main", SettingValues.MergeKind.Squash, "Fix the login");
        Assert.Equal((2, MergePlaces.Here), (merged.Commits, merged.Place));
        Assert.Equal(Git(Repo, "rev-parse", Branch), merged.Head);
        Assert.Equal(0, _work.Info(Repo, Tree, Branch, "main", since: merged.Head).Commits);
        Commit(Tree, "e.txt", "new\n", "three");
        var next = _work.Info(Repo, Tree, Branch, "main", since: merged.Head);
        Assert.Equal((1, "e.txt"), (next.Commits, Assert.Single(next.Files).Path));
        Assert.Equal("Fix the login", Git(Repo, "log", "-1", "--format=%s"));
        Assert.Equal("1", Git(Repo, "rev-list", "--count", merged.Before + "..main"));
        Undo(merged);
        Assert.False(File.Exists(Path.Combine(Repo, "c.txt")));
    }

    /// <summary>
    /// A squashed branch isn't merged as git sees it, so the plain delete refuses it; the card knows its work went in,
    /// and After a merge › Remove it and the branch removes it all the same.
    /// </summary>
    [Fact]
    public void ASquashedBranchGoesWithItsWorktreeWhenTheCardMergedIt()
    {
        Commit(Tree, "b.txt", "new\n", "one");
        Merge("main", SettingValues.MergeKind.Squash, "Fix");
        var worktrees = new Worktrees(TestServices.Git);
        Assert.Throws<IOException>(() => worktrees.Remove(Repo, Tree, Branch, deleteBranch: true, force: false));
        Assert.False(Directory.Exists(Tree), "the worktree went before the branch was refused");
        worktrees.Remove(Repo, Tree, Branch, deleteBranch: true, force: false, branchMerged: true);
        Assert.Equal("", Git(Repo, "branch", "--list", Branch));
    }

    [Fact]
    public void RebaseMovesTheBranchUpWithNoMergeCommit()
    {
        Commit(Tree, "b.txt", "new\n", "mine");
        Commit(Repo, "d.txt", "new\n", "theirs");
        Git(Repo, "switch", "-q", "-c", "release");
        var merged = Merge("main", SettingValues.MergeKind.Rebase);
        Assert.Equal(MergePlaces.Moved, merged.Place);
        Assert.Equal(Git(Repo, "rev-parse", Branch), Git(Repo, "rev-parse", "main"));
        Assert.Equal("mine|theirs", Git(Repo, "log", "-2", "--format=%s", "main").Replace("\r", "").Replace('\n', '|'));
        Undo(merged);
        Assert.Equal(merged.Before, Git(Repo, "rev-parse", "main"));
    }

    [Fact]
    public void ABranchCheckedOutInAnotherWorktreeOrNoBranchIsRefused()
    {
        Commit(Tree, "b.txt", "new\n", "another");
        Git(Repo, "worktree", "add", "-q", "-b", "other", Path.Combine(_root, "other"));
        Assert.Contains("checked out", Assert.Throws<IOException>(() => Merge("other")).Message);
        Assert.Throws<IOException>(() => Merge("nowhere"));
        Assert.Throws<IOException>(() => Merge(Branch));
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
        Assert.Throws<IOException>(() => Merge("main"));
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
        Assert.Throws<IOException>(() => Merge("main"));
        Assert.Equal("mine", File.ReadAllText(Path.Combine(Repo, ".env")));
    }

    [Fact]
    public void UndoIsRefusedOnceTheMergeWasPushedOrWithStagedChanges()
    {
        Commit(Tree, "b.txt", "new\n", "another");
        var merged = Merge("main");
        File.WriteAllText(Path.Combine(Repo, "staged.txt"), "staged");
        Git(Repo, "add", "staged.txt");
        Assert.Contains("staged", Assert.Throws<IOException>(() => Undo(merged)).Message);
        Git(Repo, "rm", "-q", "--cached", "staged.txt");
        var origin = Path.Combine(_root, "origin.git");
        Git(_root, "init", "-q", "--bare", origin);
        Git(Repo, "remote", "add", "origin", origin);
        Git(Repo, "push", "-q", "origin", "main");
        Assert.Contains("pushed", Assert.Throws<IOException>(() => Undo(merged)).Message);
        Assert.True(File.Exists(Path.Combine(Repo, "b.txt")));
    }

    [Fact]
    public void UndoKeepsWhatIsNotCommittedInTheRepository()
    {
        Commit(Tree, "b.txt", "new\n", "another");
        var merged = Merge("main");
        File.WriteAllText(Path.Combine(Repo, "mine.txt"), "mine");
        Undo(merged);
        Assert.Equal("mine", File.ReadAllText(Path.Combine(Repo, "mine.txt")));
    }
}
