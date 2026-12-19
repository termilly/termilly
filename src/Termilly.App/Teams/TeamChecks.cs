using System.IO;
using System.Text.Json;
using Termilly.Desktop.Security;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Teams;

/// <summary>The check last typed for each repository; an empty one was cleared on purpose.</summary>
internal interface ICheckMemory
{
    string? Find(string repository);
    void Keep(string repository, string check);
}

/// <summary>team-checks.json beside teams.json: a repository's git folder, and its check.</summary>
internal sealed class CheckMemoryFile(string path) : ICheckMemory
{
    public const string FileName = "team-checks.json";
    private readonly Lock _lock = new();

    /// <summary>Linux tells two folders apart by case; Windows and macOS don't.</summary>
    private static readonly StringComparer Paths = OperatingSystem.IsLinux() ? StringComparer.Ordinal : StringComparer.OrdinalIgnoreCase;

    public string? Find(string repository)
    {
        lock (_lock)
        {
            return Read().GetValueOrDefault(repository);
        }
    }

    public void Keep(string repository, string check)
    {
        lock (_lock)
        {
            var checks = Read();
            checks[repository] = check;
            AppPaths.WriteAtomically(path, JsonSerializer.Serialize(checks, TeamJson.Options));
        }
    }

    private Dictionary<string, string> Read()
    {
        try
        {
            var read = File.Exists(path) ? JsonSerializer.Deserialize<Dictionary<string, string>>(File.ReadAllText(path), TeamJson.Options) : null;
            return new Dictionary<string, string>(read ?? [], Paths);
        }
        catch (JsonException)
        {
            return new Dictionary<string, string>(Paths); // a damaged file: nothing remembered, as with teams.json
        }
    }
}

/// <summary>Which check a run in a folder starts with: what you typed for its repository, else what its files suggest.</summary>
internal sealed class TeamChecks(LocalGit git, ICheckMemory memory)
{
    private const string CommonFolder = "--git-common-dir";

    /// <summary>For the start page, where you see it before Start; empty when there's nothing to offer.</summary>
    public string Offer(string folder)
    {
        try
        {
            return memory.Find(Repository(folder)) ?? CheckSuggestion.For(new ProjectFilesOnDisk(Ask(folder, GitCommands.Options.ShowTopLevel)));
        }
        catch (Exception e) when (IsNoRepository(e))
        {
            return "";
        }
    }

    /// <summary>For a run started with no page to see it on: only what you typed yourself, never a guess.</summary>
    public string Typed(string folder)
    {
        try
        {
            return memory.Find(Repository(folder)) ?? "";
        }
        catch (Exception e) when (IsNoRepository(e))
        {
            return "";
        }
    }

    /// <summary>You typed or cleared a check, and started a run with it. One that can't be kept is typed again next time.</summary>
    public void Keep(string folder, string check)
    {
        try
        {
            memory.Keep(Repository(folder), check.Trim());
        }
        catch (Exception e) when (IsNoRepository(e))
        {
        }
    }

    /// <summary>The git folder all of a repository's worktrees share, so each has the same check.</summary>
    private string Repository(string folder) => Path.GetFullPath(Path.Combine(folder, Ask(folder, CommonFolder)));

    private string Ask(string folder, string what) => git.Text(folder, GitCommands.RevParse, what).Trim();

    private static bool IsNoRepository(Exception e) =>
        e is IOException or UnauthorizedAccessException or ProcessTimeoutException or ArgumentException or NotSupportedException;
}
