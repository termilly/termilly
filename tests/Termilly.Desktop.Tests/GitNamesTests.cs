using System.IO;

namespace Termilly.Desktop.Tests;

/// <summary>What a chat's mentions of branches, pull requests and issues are checked against (GitNames.cs).</summary>
public sealed class GitNamesTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-tests", Guid.NewGuid().ToString("N"));

    public GitNamesTests() => Directory.CreateDirectory(_dir);

    public void Dispose()
    {
        foreach (var file in Directory.EnumerateFiles(_dir, "*", SearchOption.AllDirectories))
        {
            File.SetAttributes(file, FileAttributes.Normal); // git makes its objects read-only
        }
        Directory.Delete(_dir, recursive: true);
    }

    private void Git(params string[] args) => TestServices.Git.Text(_dir, args);

    private void Repo()
    {
        Git("init", "-q", "-b", "main");
        Git("-c", "user.email=test@example.com", "-c", "user.name=Test", "commit", "-q", "--allow-empty", "-m", "first");
        Git("branch", "feature/here");
    }

    [Fact]
    public void Branches_here_and_on_origin_and_the_page_on_GitHub()
    {
        Repo();
        Git("remote", "add", "origin", "git@github.com:a/shop.git");
        Git("update-ref", "refs/remotes/origin/fix/there", "HEAD");
        Git("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/fix/there");
        Git("update-ref", "refs/remotes/other/theirs", "HEAD");
        var inside = Directory.CreateDirectory(Path.Combine(_dir, "src")).FullName;

        var names = GitNames.Of(inside, TestServices.GitRunner);

        Assert.Equal("https://github.com/a/shop", names.Web);
        Assert.Equal(["feature/here", "main"], names.Local.Order(StringComparer.Ordinal));
        Assert.Equal(["fix/there"], names.Pushed);
    }

    [Fact]
    public void Without_an_origin_there_is_no_page()
    {
        Repo();
        var names = GitNames.Of(_dir, TestServices.GitRunner);
        Assert.Null(names.Web);
        Assert.Contains("main", names.Local);
    }

    [Fact]
    public void Outside_a_repository_there_is_nothing()
    {
        var names = GitNames.Of(_dir, TestServices.GitRunner);
        Assert.Null(names.Web);
        Assert.Empty(names.Local);
        Assert.Empty(names.Pushed);
    }
}
