using System.IO;

namespace Termilly.Desktop;

/// <summary>
/// A prompt too long for a command line (js/agentcli.js agentInput): Windows takes 32,767 characters, and npm's codex.cmd
/// 8,191. It's written to a file the agent in the hidden shell reads as its input, removed when the run ends.
/// </summary>
internal static class RunInput
{
    private const string Extension = ".txt";
    /// <summary>PowerShell 5.1 pipes to programs as ASCII unless told otherwise.</summary>
    private const string PipeUtf8 = "$OutputEncoding = New-Object System.Text.UTF8Encoding $false";

    /// <summary>The file of a run's input, beside its other files.</summary>
    public static string PathOf(string runId) => Path.ChangeExtension(AskingRun.ConfigPath(runId), Extension);

    /// <summary>Writes a run's input and returns its command, reading it, as <paramref name="profile"/>'s shell says it.</summary>
    public static string Feed(string runId, string input, string command, SessionProfile profile)
    {
        if (profile.Source == ProfileSources.Ssh)
        {
            throw new NotSupportedException("The prompt is too long for a server's command line.");
        }
        var path = PathOf(runId);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, input);
        if (profile.Source == ProfileSources.Wsl)
        {
            return $"{command} < \"$(wslpath {AskingRun.Quote(Slashes(path), ProfileIcons.Wsl)})\"";
        }
        return profile.Shell switch
        {
            ProfileIcons.PowerShell => $"{PipeUtf8}; [IO.File]::ReadAllText({AskingRun.Quote(path, profile.Shell)}) | {command}",
            ProfileIcons.Cmd => $"{command} < {AskingRun.Quote(path, profile.Shell)}",
            _ => $"{command} < {AskingRun.Quote(Slashes(path), profile.Shell)}",
        };
    }

    /// <summary>Removes a run's input, once it's ended.</summary>
    public static void Forget(string runId) => AskingRun.Remove(PathOf(runId));

    /// <summary>Git Bash and wslpath read C:/dir.</summary>
    private static string Slashes(string path) => OperatingSystem.IsWindows() ? path.Replace('\\', '/') : path;
}
