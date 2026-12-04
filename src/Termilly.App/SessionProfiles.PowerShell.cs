using System.Globalization;
using System.IO;

namespace Termilly.Desktop;

/// <summary>Where PowerShell 7 was found: on PATH (started by name) or where an installer put it (started by its path).</summary>
internal sealed record PwshFound(string Path, bool OnPath);

/// <summary>
/// PowerShell 7 and Windows PowerShell (5.1) side by side, as Windows Terminal and VS Code list them: PowerShell 7 first,
/// so it stays the first shell (the agents run in it), and Windows PowerShell always, since Windows comes with it.
/// </summary>
internal static partial class SessionProfiles
{
    private const string NoLogo = " -NoLogo";
    /// <summary>Program Files' folder PowerShell 7's installer uses, with one folder a version in it ("7", "7-preview").</summary>
    private const string PowerShellFolder = "PowerShell";
    /// <summary>A version folder's mark for a preview ("7-preview"): after the releases.</summary>
    private const char PreviewMark = '-';
    /// <summary>Where the Microsoft Store's PowerShell puts its alias.</summary>
    private static readonly string[] StoreAlias = ["Microsoft", "WindowsApps"];
    /// <summary>`dotnet tool install --global PowerShell`.</summary>
    private static readonly string[] DotnetTools = [".dotnet", "tools"];
    /// <summary>`scoop install pwsh`.</summary>
    private static readonly string[] ScoopApp = ["scoop", "apps", "pwsh", "current"];

    internal static IEnumerable<SessionProfile> WindowsPowerShells(PwshFound? pwsh)
    {
        if (pwsh is not null)
        {
            var start = pwsh.OnPath ? Shells.PwshExe : $"\"{pwsh.Path}\"";
            yield return new SessionProfile(Shells.Pwsh, Shells.PowerShellName, Shells.PwshExe, ProfileIcons.Pwsh, start + NoLogo, ProfileSources.Local,
                ShellIcon: ProfileIcons.PowerShell);
        }
        yield return new SessionProfile(Shells.WindowsPowerShell, "Windows PowerShell", Shells.WindowsPowerShellExe, ProfileIcons.PowerShell, Shells.WindowsPowerShellExe + NoLogo, ProfileSources.Local);
    }

    /// <summary>pwsh.exe on <paramref name="path"/>, else the first of <paramref name="installed"/> that's there (only then looked through).</summary>
    internal static PwshFound? FindPwsh(string path, IEnumerable<string> installed)
    {
        var onPath = path.Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(dir => Path.Combine(dir, Shells.PwshExe))
            .FirstOrDefault(File.Exists);
        if (onPath is not null)
        {
            return new PwshFound(onPath, OnPath: true);
        }
        return installed.FirstOrDefault(File.Exists) is { } file ? new PwshFound(file, OnPath: false) : null;
    }

    /// <summary>pwsh.exe in each version folder of Program Files' PowerShell: the newest release first, previews last.</summary>
    internal static IEnumerable<string> InstalledPwsh(string programFilesPowerShell)
    {
        string[] folders;
        try
        {
            folders = Directory.Exists(programFilesPowerShell) ? Directory.GetDirectories(programFilesPowerShell) : [];
        }
        catch (Exception e) when (e is UnauthorizedAccessException or IOException)
        {
            return []; // a folder this user can't list: PowerShell 7 isn't found there, the other shells still are
        }
        return folders
            .Select(dir => (Dir: dir, Name: Path.GetFileName(dir)))
            .Select(v => (v.Dir, Preview: v.Name.Contains(PreviewMark), Version: int.TryParse(v.Name.Split(PreviewMark)[0], NumberStyles.None, CultureInfo.InvariantCulture, out var n) ? n : (int?)null))
            .Where(v => v.Version is not null)
            .OrderBy(v => v.Preview)
            .ThenByDescending(v => v.Version)
            .Select(v => Path.Combine(v.Dir, Shells.PwshExe));
    }

    /// <summary>Where installers put PowerShell 7 when it isn't on PATH: Program Files, the Store, dotnet tools, scoop.</summary>
    private static IEnumerable<string> PwshPlaces()
    {
        foreach (var installed in InstalledPwsh(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), PowerShellFolder)))
        {
            yield return installed;
        }
        var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        yield return Path.Combine([Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), .. StoreAlias, Shells.PwshExe]);
        yield return Path.Combine([home, .. DotnetTools, Shells.PwshExe]);
        yield return Path.Combine([home, .. ScoopApp, Shells.PwshExe]);
    }

    private static PwshFound? FindPwsh() => FindPwsh(Environment.GetEnvironmentVariable(SystemVariables.Path) ?? "", PwshPlaces());
}
