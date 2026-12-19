namespace Termilly.Desktop.Services;

/// <summary>The system's own shell, for a command run as typed (a team's check, a worktree's set-up): cmd on Windows, sh elsewhere.</summary>
internal static class SystemShell
{
    public const string Windows = "cmd.exe";
    public const string Unix = "/bin/sh";
    /// <summary>sh's option for a command given as one argument.</summary>
    public const string UnixCommandOption = "-c";
}
