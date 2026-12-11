namespace Termilly.Desktop;

/// <summary>
/// How far the start-up screen's line is filled, in percent, at each step of the start: on the window's own screen
/// on Windows (StartupLine) and on the page's on Linux and macOS (js/startupline.js).
/// </summary>
internal static class StartupLinePercent
{
    /// <summary>The window shows.</summary>
    public const int Window = 15;
    /// <summary>The page's scripts have all run.</summary>
    public const int Page = 40;
    /// <summary>The saved workspaces went to the page.</summary>
    public const int Workspace = 70;
    /// <summary>The first terminal is up: the screen gives way to the page.</summary>
    public const int FirstTerminal = 100;
}
