using System.Text.Json;

namespace Termilly.Agent;

/// <summary>
/// What OpenCode gets: its "system" theme, which draws on the terminal's own background with its colours, for this run
/// only. Not when the user picked a theme themselves, in OpenCode's config or in the same variable.
/// </summary>
/// <param name="variable">Reads an environment variable.</param>
/// <param name="read">Reads a file; null when there's none.</param>
internal sealed class OpenCodeStarter(Func<string, string?> variable, Func<string, string?> read) : IAgentStarter
{
    /// <summary>OpenCode's variable for settings of its interface, which go over those in its file.</summary>
    internal const string Settings = "OPENCODE_CLI_CONFIG_CONTENT";
    internal const string SystemTheme = """{"theme":{"name":"system"}}""";

    /// <summary>Where OpenCode keeps its config: its own variable, else the XDG folder, on every system.</summary>
    internal const string ConfigFolder = "OPENCODE_CONFIG_DIR";
    internal const string XdgConfig = "XDG_CONFIG_HOME";
    private const string DefaultConfig = ".config";
    private const string InterfaceFile = "cli.json";
    private const string ThemeKey = "theme";

    private static readonly JsonDocumentOptions Jsonc = new() { CommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true };

    /// <summary>The one the helper uses: this process's variables and the user's files.</summary>
    public static OpenCodeStarter ForThisUser() => new(Environment.GetEnvironmentVariable, ReadFile);

    public IReadOnlyList<string> Arguments(AgentLaunch launch) => [];

    public IReadOnlyDictionary<string, string> Variables(AgentLaunch launch) =>
        string.IsNullOrEmpty(variable(Settings)) && !HasOwnTheme() ? new Dictionary<string, string> { [Settings] = SystemTheme } : [];

    private bool HasOwnTheme()
    {
        if (read(Path.Combine(Folder(), InterfaceFile)) is not { } text)
        {
            return false;
        }
        try
        {
            using var settings = JsonDocument.Parse(text, Jsonc);
            return settings.RootElement.ValueKind == JsonValueKind.Object && settings.RootElement.TryGetProperty(ThemeKey, out _);
        }
        catch (JsonException)
        {
            return true; // can't tell: left as it is
        }
    }

    private string Folder()
    {
        if (variable(ConfigFolder) is { Length: > 0 } own)
        {
            return own;
        }
        var root = variable(XdgConfig) is { Length: > 0 } xdg ? xdg : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), DefaultConfig);
        return Path.Combine(root, AgentKinds.OpenCode);
    }

    private static string? ReadFile(string path)
    {
        try
        {
            return File.Exists(path) ? File.ReadAllText(path) : null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return ""; // there, but not to be read now: not valid JSON, so left as it is
        }
    }
}
