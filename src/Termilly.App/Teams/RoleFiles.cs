using System.IO;
using System.Text;

namespace Termilly.Desktop.Teams;

/// <summary>A role file Import lists: where it is, its name, and what it says it's for.</summary>
internal sealed record ListedRoleFile(string Path, string File, string Description);

/// <summary>The role files of one folder, under the folder's name as Import shows it.</summary>
internal sealed record RoleFileGroup(string Label, IReadOnlyList<ListedRoleFile> Files);

/// <summary>Role files (.claude/agents/*.md) on this computer.</summary>
internal interface IRoleFiles
{
    /// <summary>The files in <paramref name="folder"/>'s and your own .claude/agents; a folder with none is left out.</summary>
    IReadOnlyList<RoleFileGroup> List(string? folder);

    /// <summary>Throws a <see cref="TeamRuleException"/> with a message for you when the file can't be used.</summary>
    RoleFile Read(string path);

    /// <summary>Throws a <see cref="TeamRuleException"/> when it can't be written.</summary>
    void Write(string path, RoleFile role);

    /// <summary>Where Export starts: the first .claude/agents there is, or none.</summary>
    string? SaveFolder(string? folder);
}

internal sealed class RoleFilesOnDisk(string home) : IRoleFiles
{
    /// <summary>The biggest file imported: instructions are sent to an agent, a few pages at most.</summary>
    public const int MaxBytes = 64 * 1024;
    private const string Pattern = "*.md";
    private const string Agents = ".claude/agents";
    private const string HomeMark = "~";
    private static readonly UTF8Encoding Utf8 = new(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: true);

    public IReadOnlyList<RoleFileGroup> List(string? folder) =>
        [.. Folders(folder).Select(f => new RoleFileGroup($"{f.Name}/{Agents}", Listed(f.Path))).Where(g => g.Files.Count > 0)];

    public string? SaveFolder(string? folder) => Folders(folder).Select(f => f.Path).FirstOrDefault(Directory.Exists);

    public RoleFile Read(string path)
    {
        var file = Path.GetFileName(path);
        try
        {
            using var stream = File.OpenRead(path);
            var bytes = new byte[MaxBytes + 1];
            var length = stream.ReadAtLeast(bytes, bytes.Length, throwOnEndOfStream: false);
            if (length > MaxBytes)
            {
                throw new TeamRuleException($"{file} is too large to import (over {MaxBytes / 1024} KB).");
            }
            var text = Utf8.GetString(bytes, 0, length);
            if (text.Contains('\0', StringComparison.Ordinal))
            {
                throw new TeamRuleException($"{file} isn't a text file.");
            }
            var role = RoleFile.Parse(text);
            return !string.IsNullOrWhiteSpace(role.Instructions) ? role : throw new TeamRuleException($"{file} has no instructions.");
        }
        catch (DecoderFallbackException)
        {
            throw new TeamRuleException($"{file} isn't a text file.");
        }
        catch (FormatException e)
        {
            throw new TeamRuleException($"{file} can't be imported: {e.Message}.");
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException)
        {
            throw new TeamRuleException($"{file} couldn't be read.");
        }
    }

    public void Write(string path, RoleFile role)
    {
        var text = role.Write();
        if (Utf8.GetByteCount(text) > MaxBytes)
        {
            throw new TeamRuleException($"{Path.GetFileName(path)} wasn't saved: over {MaxBytes / 1024} KB is too large to import again.");
        }
        try
        {
            AppPaths.WriteAtomically(path, text);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException)
        {
            throw new TeamRuleException($"{Path.GetFileName(path)} couldn't be saved.");
        }
    }

    /// <summary>The team's folder first, then your own; once when they're the same.</summary>
    private IEnumerable<(string Name, string Path)> Folders(string? folder)
    {
        var mine = (Name: HomeMark, Path: Path.GetFullPath(Path.Combine(home, Agents)));
        if (!string.IsNullOrWhiteSpace(folder) && Path.GetFullPath(Path.Combine(folder, Agents)) is var theirs && theirs != mine.Path)
        {
            yield return (Path.GetFileName(Path.TrimEndingDirectorySeparator(folder)), theirs);
        }
        yield return mine;
    }

    private IReadOnlyList<ListedRoleFile> Listed(string agents)
    {
        try
        {
            return Directory.Exists(agents)
                ? [.. Directory.EnumerateFiles(agents, Pattern).Order(StringComparer.OrdinalIgnoreCase).Select(Describe)]
                : [];
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return [];
        }
    }

    /// <summary>A file that can't be used is still listed: picking it says why.</summary>
    private ListedRoleFile Describe(string path)
    {
        var description = "";
        try
        {
            description = Read(path).Description ?? "";
        }
        catch (TeamRuleException)
        {
        }
        return new ListedRoleFile(path, Path.GetFileName(path), description);
    }
}
