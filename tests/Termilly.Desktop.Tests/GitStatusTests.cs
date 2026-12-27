using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Tests;

public sealed class GitStatusTests
{
    private sealed class CountingGit : IProcessRunner
    {
        public int Calls { get; private set; }

        public ProcessResult Run(ProcessRequest request)
        {
            Calls++;
            return new(0, [], "", false);
        }

        public Task<ProcessResult> RunAsync(ProcessRequest request, CancellationToken cancel = default) => Task.FromResult(Run(request));
    }

    [Fact]
    public void Forced_refresh_runs_status_and_log_once_per_repository()
    {
        var dir = Directory.CreateTempSubdirectory("termilly-roots-");
        try
        {
            dir.CreateSubdirectory(".git");
            var child = dir.CreateSubdirectory("nested");
            var runner = new CountingGit();
            var status = new GitStatus(new LocalGit(runner));
            var states = status.ForFolders([dir.FullName, child.FullName], force: true);
            Assert.Equal(2, states.Count);
            Assert.Same(states[0].State, states[1].State);
            Assert.Equal(2, runner.Calls);
        }
        finally
        {
            dir.Delete(recursive: true);
        }
    }

    [Fact]
    public void Porcelain_v2_gives_branch_changes_and_ahead_behind()
    {
        const string output = "# branch.oid 1a2b3c4d\n# branch.head issue/37-git-ports\n# branch.upstream origin/issue/37-git-ports\n# branch.ab +2 -1\n"
            + "1 .M N... 100644 100644 100644 aaa bbb src/a.ts\n2 R. N... 100644 100644 100644 ccc ddd R100 b.ts\tc.ts\n? new.txt\n";

        var s = GitStatus.Parse(@"D:\repo", output, "1a2b3c4 Add ports");

        Assert.Equal(new GitState(@"D:\repo", "issue/37-git-ports", false, 3, 2, 1, "origin/issue/37-git-ports", "1a2b3c4 Add ports", Untracked: 1), s);
    }

    [Fact]
    public void Untracked_files_and_conflicts_are_counted_apart_too()
    {
        var s = GitStatus.Parse("/r", "# branch.head main\n1 .M N... 1 1 1 a b a.ts\nu UU N... 1 1 1 1 a b c b.ts\n? c.ts\n? d/\n", null);

        Assert.Equal((4, 1, 1, 1), (s.Changed, s.Untracked, s.NewFolders, s.Conflicted));
    }

    [Fact]
    public void A_detached_head_and_a_clean_tree()
    {
        var s = GitStatus.Parse("/r", "# branch.oid abc\n# branch.head (detached)\n", null);

        Assert.True(s.Detached);
        Assert.Null(s.Branch);
        Assert.Equal((0, 0, 0), (s.Changed, s.Ahead, s.Behind));
    }

    [Fact]
    public void A_linked_worktree_is_told_from_the_repository_and_from_a_submodule()
    {
        var dir = Directory.CreateTempSubdirectory("termilly-worktree-");
        try
        {
            var (repo, worktree, submodule) = (dir.CreateSubdirectory("repo"), dir.CreateSubdirectory("tree"), dir.CreateSubdirectory("sub"));
            repo.CreateSubdirectory(".git");
            File.WriteAllText(Path.Combine(worktree.FullName, ".git"), "gitdir: D:/repo/.git/worktrees/tree\n");
            File.WriteAllText(Path.Combine(submodule.FullName, ".git"), "gitdir: ../.git/modules/sub\n");

            Assert.False(GitStatus.IsWorktree(repo.FullName));
            Assert.True(GitStatus.IsWorktree(worktree.FullName));
            Assert.False(GitStatus.IsWorktree(submodule.FullName));
        }
        finally
        {
            dir.Delete(recursive: true);
        }
    }

    [Fact]
    public void The_repository_root_is_where_dot_git_is()
    {
        var root = Path.Combine(Path.GetTempPath(), $"termilly-git-{Guid.NewGuid():N}");
        Directory.CreateDirectory(Path.Combine(root, ".git"));
        Directory.CreateDirectory(Path.Combine(root, "src", "deep"));
        try
        {
            Assert.Equal(root, GitStatus.RootOf(Path.Combine(root, "src", "deep")));
        }
        finally
        {
            Directory.Delete(root, recursive: true);
        }
    }
}
