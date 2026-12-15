using Termilly.Desktop;

namespace Termilly.Core.Tests;

/// <summary>A repository's own agent guides (.termilly/guides/*.md), read and written.</summary>
public sealed class RepoGuidesTests : IDisposable
{
    private readonly string _repo = Path.Combine(Path.GetTempPath(), "termilly-guides-" + Guid.NewGuid().ToString("N"));

    public RepoGuidesTests()
    {
        Directory.CreateDirectory(Path.Combine(_repo, ".git"));
    }

    public void Dispose()
    {
        if (Directory.Exists(_repo))
        {
            foreach (var entry in Directory.EnumerateFileSystemEntries(_repo, "*", SearchOption.AllDirectories))
            {
                File.SetAttributes(entry, FileAttributes.Normal);
            }
            Directory.Delete(_repo, recursive: true);
        }
    }

    [Fact]
    public void A_repository_without_guides_has_none_and_a_folder_outside_one_has_no_root()
    {
        var found = RepoGuides.Read("r1", _repo);
        Assert.Equal(_repo, found.Root);
        Assert.Empty(found.Guides);
        Assert.Null(RepoGuides.Read("r2", Path.GetTempPath()).Root);
    }

    [Fact]
    public void A_guide_written_is_read_back_from_a_folder_deep_inside_and_an_empty_one_removes_the_file()
    {
        RepoGuides.Write(_repo, SettingValues.GuideKind.Worktree, "Commit when you finish.\n");
        var deep = Path.Combine(_repo, "src");
        Directory.CreateDirectory(deep);

        Assert.Equal("Commit when you finish.\n", RepoGuides.Read(null, deep).Guides[SettingValues.GuideKind.Worktree]);
        Assert.True(File.Exists(Path.Combine(_repo, ".termilly", "guides", "worktree.md")));

        RepoGuides.Write(_repo, SettingValues.GuideKind.Worktree, "  ");
        Assert.Empty(RepoGuides.Read(null, _repo).Guides);
        Assert.False(Directory.Exists(Path.Combine(_repo, ".termilly")), "nothing else was in it");
    }

    [Fact]
    public void Only_known_guides_are_written_and_only_at_a_repository_top()
    {
        Assert.Throws<ArgumentException>(() => RepoGuides.Write(_repo, "../escape", "x"));
        var sub = Path.Combine(_repo, "src");
        Directory.CreateDirectory(sub);
        Assert.Throws<IOException>(() => RepoGuides.Write(sub, SettingValues.GuideKind.Worker, "x"));
    }

    [Fact]
    public void Files_that_are_not_guides_are_left_out()
    {
        var folder = Path.Combine(_repo, ".termilly", "guides");
        Directory.CreateDirectory(folder);
        File.WriteAllText(Path.Combine(folder, "notes.md"), "mine");
        Assert.Empty(RepoGuides.Read(null, _repo).Guides);
    }

    [Fact]
    public void A_worktree_gets_the_guides_of_the_checkout_it_was_made_from()
    {
        RepoGuides.Write(_repo, SettingValues.GuideKind.Worker, "Only the job.");
        var gitDir = Path.Combine(_repo, ".git", "worktrees", "wt");
        Directory.CreateDirectory(gitDir);
        File.WriteAllText(Path.Combine(gitDir, "commondir"), "../..");
        var worktree = _repo + ".wt";
        Directory.CreateDirectory(worktree);
        try
        {
            File.WriteAllText(Path.Combine(worktree, ".git"), "gitdir: " + gitDir);
            var found = RepoGuides.Read(null, worktree);
            Assert.Equal(_repo, found.Root);
            Assert.Equal("Only the job.", found.Guides[SettingValues.GuideKind.Worker]);
        }
        finally
        {
            Directory.Delete(worktree, recursive: true);
        }
    }

    [Fact]
    public void A_guide_is_not_written_through_a_link_out_of_the_repository()
    {
        var elsewhere = _repo + ".elsewhere";
        Directory.CreateDirectory(elsewhere);
        var link = Path.Combine(_repo, ".termilly");
        MakeFolderLink(link, elsewhere);
        try
        {
            Assert.Throws<IOException>(() => RepoGuides.Write(_repo, SettingValues.GuideKind.Worker, "Only the job."));
            Assert.Empty(Directory.EnumerateFileSystemEntries(elsewhere));
        }
        finally
        {
            Directory.Delete(link);
            Directory.Delete(elsewhere, recursive: true);
        }
    }

    [Fact]
    public void A_guide_longer_than_settings_keep_is_not_written()
    {
        Assert.Throws<ArgumentException>(() => RepoGuides.Write(_repo, SettingValues.GuideKind.Worker, new string('x', SettingValues.GuideText.MaxLength + 1)));
        Assert.False(File.Exists(RepoGuides.PathOf(_repo, SettingValues.GuideKind.Worker)));
    }

    [Fact]
    public void A_git_file_that_cannot_be_followed_gives_no_guides_instead_of_failing()
    {
        Directory.Delete(Path.Combine(_repo, ".git"));
        File.WriteAllText(Path.Combine(_repo, ".git"), "gitdir: bad\0path");
        var found = RepoGuides.Read("r1", _repo);
        Assert.Empty(found.Guides);
    }

    [Fact]
    public void A_leftover_temporary_file_linked_elsewhere_is_not_written_through()
    {
        var outside = _repo + ".outside.txt";
        File.WriteAllText(outside, "keep me");
        var path = RepoGuides.PathOf(_repo, SettingValues.GuideKind.Worker);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        MakeFileHardLink(path + ".tmp", outside);
        try
        {
            RepoGuides.Write(_repo, SettingValues.GuideKind.Worker, "Only the job.");
            Assert.Equal("keep me", File.ReadAllText(outside));
            Assert.Equal("Only the job.", File.ReadAllText(path));
        }
        finally
        {
            File.Delete(outside);
        }
    }

    [Fact]
    public void A_guide_checked_out_with_windows_line_ends_counts_its_lines_once()
    {
        var path = RepoGuides.PathOf(_repo, SettingValues.GuideKind.Worker);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, string.Concat(Enumerable.Repeat("abc\r\n", 1800)));
        Assert.Equal(string.Concat(Enumerable.Repeat("abc\n", 1800)), RepoGuides.Read(null, _repo).Guides[SettingValues.GuideKind.Worker]);
    }

    /// <summary>A second name for a file (a hard link): no privilege needed on Windows or elsewhere.</summary>
    private static void MakeFileHardLink(string link, string target)
    {
        var (program, args) = OperatingSystem.IsWindows() ? ("cmd.exe", new[] { "/c", "mklink", "/H", link, target }) : ("ln", new[] { target, link });
        using var made = System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(program, args) { CreateNoWindow = true, UseShellExecute = false, RedirectStandardOutput = true })!;
        made.WaitForExit();
        Assert.Equal(0, made.ExitCode);
    }

    /// <summary>A folder link: a junction on Windows, which needs no privilege there (a symbolic link does).</summary>
    private static void MakeFolderLink(string link, string target)
    {
        if (!OperatingSystem.IsWindows())
        {
            Directory.CreateSymbolicLink(link, target);
            return;
        }
        using var mklink = System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("cmd.exe", ["/c", "mklink", "/J", link, target]) { CreateNoWindow = true, UseShellExecute = false, RedirectStandardOutput = true })!;
        mklink.WaitForExit();
        Assert.Equal(0, mklink.ExitCode);
    }
}
