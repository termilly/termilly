namespace Termilly.Shared;

/// <summary>
/// Termilly's profile for Codex (codex -p termilly): a file in Codex's config folder that Codex lays over the user's
/// config. The helper writes Termilly's lines to it at each start; Codex saves there what the user picks while it runs
/// with it (the model and effort of its /model), and the app reads and saves the same two.
/// </summary>
internal static class CodexProfile
{
    public const string Name = "termilly";
    private const string FileEnd = ".config.toml";

    /// <summary>The file's name in Codex's config folder.</summary>
    public const string File = Name + FileEnd;
}
