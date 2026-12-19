using System.IO;
using System.Text.Json;

namespace Termilly.Desktop.Teams;

/// <summary>The files at the top of a repository, to tell how its tests are run.</summary>
internal interface IProjectFiles
{
    /// <summary>Whether a file matches a pattern ("*.sln").</summary>
    bool Any(string pattern);
    /// <summary>A file's text, or null when it isn't there or can't be read.</summary>
    string? Read(string name);
}

internal sealed class ProjectFilesOnDisk(string root) : IProjectFiles
{
    public bool Any(string pattern)
    {
        try
        {
            return Directory.EnumerateFiles(root, pattern).Any();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    public string? Read(string name)
    {
        try
        {
            var path = Path.Combine(root, name);
            return File.Exists(path) ? File.ReadAllText(path) : null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }
}

/// <summary>
/// The check offered for a repository nobody typed one for: how its kind of project runs its tests; empty when its files
/// don't say.
/// </summary>
internal static class CheckSuggestion
{
    private const string PackageJson = "package.json";
    private const string Scripts = "scripts";
    private const string TestScript = "test";
    /// <summary>What npm init writes for a project with no tests.</summary>
    private const string NoTests = "no test specified";
    private const string IncludeList = ".worktreeinclude";
    private const string Modules = "node_modules";
    private const string PyProject = "pyproject.toml";
    private const string PytestTable = "[tool.pytest";

    /// <summary>
    /// How each package manager installs exactly what its lock file says, then runs the tests: the check runs in the
    /// team's own worktree, which starts with no node_modules.
    /// </summary>
    private static readonly (string LockFile, string Install, string Test)[] Managers =
    [
        ("pnpm-lock.yaml", "pnpm install --frozen-lockfile", "pnpm test"),
        ("yarn.lock", "yarn install --frozen-lockfile", "yarn test"),
        ("package-lock.json", "npm ci", "npm test"),
    ];

    /// <summary>Projects told by a file's name alone, and how their tests are run.</summary>
    private static readonly (string Pattern, string Check)[] ByFile =
    [
        ("*.sln", "dotnet test"), ("*.slnx", "dotnet test"), ("Cargo.toml", "cargo test"), ("go.mod", "go test ./..."), ("pytest.ini", "pytest -q"),
    ];

    public static string For(IProjectFiles files)
    {
        if (HasTestScript(files.Read(PackageJson)))
        {
            return NodeCheck(files);
        }
        var known = ByFile.FirstOrDefault(p => files.Any(p.Pattern)).Check;
        return known ?? (files.Read(PyProject)?.Contains(PytestTable, StringComparison.Ordinal) == true ? "pytest -q" : "");
    }

    private static string NodeCheck(IProjectFiles files)
    {
        var (lockFile, install, test) = Managers.FirstOrDefault(m => files.Any(m.LockFile));
        if (lockFile is null)
        {
            return "npm test";
        }
        // .worktreeinclude copies node_modules into each worktree: nothing to install.
        return files.Read(IncludeList)?.Contains(Modules, StringComparison.Ordinal) == true ? test : $"{install} && {test}";
    }

    private static bool HasTestScript(string? package)
    {
        if (package is null)
        {
            return false;
        }
        try
        {
            using var doc = JsonDocument.Parse(package);
            return doc.RootElement.ValueKind == JsonValueKind.Object
                && doc.RootElement.TryGetProperty(Scripts, out var scripts) && scripts.ValueKind == JsonValueKind.Object
                && Json.Str(scripts, TestScript) is { Length: > 0 } test && !test.Contains(NoTests, StringComparison.Ordinal);
        }
        catch (JsonException)
        {
            return false;
        }
    }
}
