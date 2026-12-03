namespace Termilly.Desktop;

/// <summary>Where PowerShell 7 was found: on PATH (started by name) or where an installer put it (started by its path).</summary>
internal sealed record PwshFound(string Path, bool OnPath);

internal static partial class SessionProfiles
{
    internal static IEnumerable<SessionProfile> WindowsPowerShells(PwshFound? pwsh) => throw new NotImplementedException();

    internal static PwshFound? FindPwsh(string path, IReadOnlyList<string> installed) => throw new NotImplementedException();

    internal static IEnumerable<string> InstalledPwsh(string programFilesPowerShell) => throw new NotImplementedException();
}
