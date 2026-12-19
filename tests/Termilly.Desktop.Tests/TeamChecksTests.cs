using System.IO;
using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>Checks with nothing remembered, for tests about something else.</summary>
internal static class TestChecks
{
    private sealed class Nothing : ICheckMemory
    {
        public string? Find(string repository) => null;
        public void Keep(string repository, string check) { }
    }

    public static TeamChecks None { get; } = new(TestServices.Git, new Nothing());
}

/// <summary>The check a run starts with: what was typed for its repository, else what its files suggest.</summary>
public sealed class TeamChecksTests : IDisposable
{
    private sealed class Files : Dictionary<string, string>, IProjectFiles
    {
        public bool Any(string pattern) => Keys.Any(k => pattern.StartsWith('*') ? k.EndsWith(pattern[1..], StringComparison.Ordinal) : k == pattern);
        public string? Read(string name) => this.GetValueOrDefault(name);
    }

    private const string WithTests = """{ "scripts": { "test": "node --test" } }""";
    private readonly string _root = Path.Combine(Path.GetTempPath(), $"termilly-teamchecks-{Guid.NewGuid():N}");
    private string Repo => Path.Combine(_root, "app");
    private string Saved => Path.Combine(_root, CheckMemoryFile.FileName);

    public TeamChecksTests()
    {
        Directory.CreateDirectory(Path.Combine(Repo, "src"));
        TestServices.Git.Text(Repo, "init", "-q", "-b", "main");
        File.WriteAllText(Path.Combine(Repo, "package.json"), WithTests);
    }

    public void Dispose()
    {
        foreach (var file in Directory.EnumerateFiles(_root, "*", SearchOption.AllDirectories))
        {
            File.SetAttributes(file, FileAttributes.Normal);
        }
        Directory.Delete(_root, recursive: true);
    }

    private TeamChecks Checks() => new(TestServices.Git, new CheckMemoryFile(Saved));

    [Theory]
    [InlineData("package.json", WithTests, "npm test")]
    [InlineData("package.json", """{ "scripts": { "test": "echo \"Error: no test specified\" && exit 1" } }""", "")]
    [InlineData("package.json", """{ "scripts": { "build": "tsc" } }""", "")]
    [InlineData("package.json", "[]", "")]
    [InlineData("package.json", "{ broken", "")]
    [InlineData("App.sln", "", "dotnet test")]
    [InlineData("App.slnx", "", "dotnet test")]
    [InlineData("Cargo.toml", "", "cargo test")]
    [InlineData("go.mod", "", "go test ./...")]
    [InlineData("pytest.ini", "", "pytest -q")]
    [InlineData("pyproject.toml", "[tool.pytest.ini_options]", "pytest -q")]
    [InlineData("pyproject.toml", "[project]", "")]
    [InlineData("readme.md", "", "")]
    public void A_projects_files_say_how_its_tests_are_run(string file, string text, string check) =>
        Assert.Equal(check, CheckSuggestion.For(new Files { [file] = text }));

    [Theory]
    [InlineData("package-lock.json", "npm ci && npm test")]
    [InlineData("pnpm-lock.yaml", "pnpm install --frozen-lockfile && pnpm test")]
    [InlineData("yarn.lock", "yarn install --frozen-lockfile && yarn test")]
    public void A_lock_file_installs_first_as_the_teams_worktree_has_no_packages(string lockFile, string check) =>
        Assert.Equal(check, CheckSuggestion.For(new Files { ["package.json"] = WithTests, [lockFile] = "" }));

    [Fact]
    public void Packages_copied_into_worktrees_are_not_installed() =>
        Assert.Equal("npm test", CheckSuggestion.For(new Files { ["package.json"] = WithTests, ["package-lock.json"] = "", [".worktreeinclude"] = "node_modules/\n" }));

    [Fact]
    public void A_typed_check_is_offered_next_time_in_any_folder_of_the_repository()
    {
        Assert.Equal("npm test", Checks().Offer(Repo));
        Assert.Equal("", Checks().Typed(Repo));

        Checks().Keep(Path.Combine(Repo, "src"), " npm run check ");

        Assert.Equal("npm run check", Checks().Offer(Repo));
        Assert.Equal("npm run check", Checks().Typed(Path.Combine(Repo, "src")));
    }

    [Fact]
    public void A_cleared_check_stays_cleared()
    {
        Checks().Keep(Repo, "");

        Assert.Equal("", Checks().Offer(Repo));
    }

    [Fact]
    public void A_folder_that_is_no_repository_has_none()
    {
        Assert.Equal("", Checks().Offer(Path.Combine(_root, "gone")));
        Assert.Equal("", Checks().Typed(""));
        Checks().Keep(Path.Combine(_root, "gone"), "x");
        Assert.False(File.Exists(Saved));
    }
}
