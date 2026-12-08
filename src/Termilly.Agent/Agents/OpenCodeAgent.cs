using System.Text.Json;

namespace Termilly.Agent;

/// <summary>
/// What OpenCode gets, for this run only: its "system" theme, which draws on the terminal's own background with its
/// colours, and no tabs of its own. With them, terminals in one folder share their sessions and each reports the others'
/// state as its own; OpenCode leaves them out by itself in other apps of many terminals. What the user set themselves, in
/// OpenCode's config or in the same variable, stays.
/// </summary>
/// <param name="variable">Reads an environment variable.</param>
/// <param name="read">Reads a file; null when there's none.</param>
internal sealed class OpenCodeStarter(Func<string, string?> variable, Func<string, string?> read) : IAgentStarter
{
    /// <summary>OpenCode's variable for settings of its interface, which go over those in its file.</summary>
    internal const string Settings = "OPENCODE_CLI_CONFIG_CONTENT";

    /// <summary>Where OpenCode keeps its config: its own variable, else the XDG folder, on every system.</summary>
    internal const string ConfigFolder = "OPENCODE_CONFIG_DIR";
    internal const string XdgConfig = "XDG_CONFIG_HOME";
    private const string DefaultConfig = ".config";
    private const string InterfaceFile = "cli.json";
    /// <summary>What Termilly sets: each only when the user's file doesn't have it.</summary>
    private static readonly (string Key, string Value)[] Ours = [("theme", """{"name":"system"}"""), ("tabs", """{"mode":"off"}""")];

    private static readonly JsonDocumentOptions Jsonc = new() { CommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true };

    /// <summary>The one the helper uses: this process's variables and the user's files.</summary>
    public static OpenCodeStarter ForThisUser() => new(Environment.GetEnvironmentVariable, ReadFile);

    public IReadOnlyList<string> Arguments(AgentLaunch launch) => [];

    public IReadOnlyDictionary<string, string> Variables(AgentLaunch launch) =>
        string.IsNullOrEmpty(variable(Settings)) && Missing() is { Count: > 0 } missing
            ? new Dictionary<string, string> { [Settings] = $"{{{string.Join(',', missing)}}}" }
            : [];

    /// <summary>The settings of ours the user's file leaves open, as JSON; none when it can't be read.</summary>
    private List<string> Missing()
    {
        if (read(Path.Combine(Folder(), InterfaceFile)) is not { } text)
        {
            return Json(_ => true);
        }
        try
        {
            using var settings = JsonDocument.Parse(text, Jsonc);
            return Json(key => settings.RootElement.ValueKind != JsonValueKind.Object || !settings.RootElement.TryGetProperty(key, out _));
        }
        catch (JsonException)
        {
            return []; // can't tell: left as it is
        }
    }

    private static List<string> Json(Func<string, bool> open) =>
        [.. Ours.Where(s => open(s.Key)).Select(s => $"\"{s.Key}\":{s.Value}")];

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
