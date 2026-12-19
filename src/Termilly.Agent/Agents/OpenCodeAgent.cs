using System.Text.Json;
using System.Text.Json.Nodes;

namespace Termilly.Agent;

/// <summary>
/// What OpenCode gets, for this run only: its "system" theme, which draws on the terminal's own background with its
/// colours, and no tabs of its own. With them, terminals in one folder share their sessions and each reports the others'
/// state as its own; OpenCode leaves them out by itself in other apps of many terminals. What the user set themselves, in
/// OpenCode's config or in the same variable, stays. A session (OpenCode itself, mini or run) also gets Termilly's MCP
/// server, in its config variable, and runs on a server of its own (--standalone): OpenCode's shared background service
/// reads no variable of a terminal's. An OpenCode older than that option (OpenCodeOptions) runs its sessions on a server
/// of its own anyway, so it starts without it.
/// </summary>
/// <param name="variable">Reads an environment variable.</param>
/// <param name="read">Reads a file; null when there's none.</param>
/// <param name="guides">Writes the guides this terminal's agent starts with to a file; null when there are none.</param>
/// <param name="knowsStandalone">Whether the OpenCode at a path knows --standalone (unknown: it does).</param>
internal sealed class OpenCodeStarter(Func<string, string?> variable, Func<string, string?> read, Func<AgentLaunch, string?> guides,
    Func<AgentLaunch, string, bool>? knowsStandalone = null) : IAgentStarter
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
    public static OpenCodeStarter ForThisUser() => new(Environment.GetEnvironmentVariable, ReadFile, GuidesFile.Write,
        (launch, program) => OpenCodeOptions.ForThisUser(launch.Settings).KnowsStandalone(program));

    /// <summary>OpenCode's variable for its config, laid over its files.</summary>
    internal const string Config = "OPENCODE_CONFIG_CONTENT";

    /// <summary>Runs a session on a server of its own, which reads the config variable.</summary>
    internal const string Standalone = "--standalone";

    /// <summary>OpenCode's commands that are a session: its others (models, auth, upgrade) get no server of their own.</summary>
    private static readonly HashSet<string> SessionCommands = ["mini", "run"];
    private static readonly HashSet<string> OtherCommands =
    [
        "upgrade", "update", "uninstall", "acp", "api", "debug", "auth", "mcp", "plugin", "models", "stats", "session",
        "service", "reload", "machine", "pair", "serve",
    ];

    public IReadOnlyList<string> Arguments(AgentLaunch launch) =>
        GetsServer(launch) && (launch.Agent is not { } program || knowsStandalone?.Invoke(launch, program) != false) ? [Standalone] : [];

    public IReadOnlyDictionary<string, string> Variables(AgentLaunch launch)
    {
        var values = new Dictionary<string, string>();
        if (string.IsNullOrEmpty(variable(Settings)) && Missing() is { Count: > 0 } missing)
        {
            values[Settings] = $"{{{string.Join(',', missing)}}}";
        }
        if (GetsServer(launch) && UsersConfig() is { } own)
        {
            var config = OpenCodeConfig.Over(own, launch.CliProgram, variable(AgentStartVariables.Model), variable(AgentStartVariables.ReadOnly) == AgentStartVariables.On);
            values[Config] = OpenCodeConfig.Reading(config, guides(launch)).ToJsonString();
        }
        return values;
    }

    /// <summary>
    /// Whether this run is a session that gets Termilly's server: OpenCode itself (no command, or a folder to start in),
    /// mini or run, unless the user's own config variable can't be added to.
    /// </summary>
    private bool GetsServer(AgentLaunch launch) =>
        UsersConfig() is not null
        && ((launch.UserArguments ?? []).FirstOrDefault(a => !a.StartsWith('-')) is not { } first || SessionCommands.Contains(first) || !OtherCommands.Contains(first));

    /// <summary>
    /// The config the user put in the variable themselves, which Termilly's part is added to: empty when there's none;
    /// null when it isn't a JSON object (then it stays as it is, and OpenCode says what's wrong).
    /// </summary>
    private JsonObject? UsersConfig()
    {
        if (variable(Config) is not { Length: > 0 } own)
        {
            return [];
        }
        try
        {
            return JsonNode.Parse(own, documentOptions: Jsonc) as JsonObject;
        }
        catch (JsonException)
        {
            return null;
        }
    }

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

/// <summary>
/// Termilly's part of OpenCode's config: its MCP server, started as Claude Code's is (termilly mcp), and the model and
/// read-only its terminal asks for (a team member's, a worker's), which its command can't say.
/// </summary>
internal static class OpenCodeConfig
{
    /// <summary>The server's name, which OpenCode puts before its tools' names (termilly.list_terminals).</summary>
    internal const string Server = "termilly";
    private const string McpCommand = "mcp";
    /// <summary>OpenCode's own agent that only reads and plans.</summary>
    private const string PlanAgent = "plan";

    private static class Keys
    {
        public const string Mcp = "mcp";
        public const string Type = "type";
        public const string Local = "local";
        public const string Command = "command";
        public const string Enabled = "enabled";
        public const string Model = "model";
        public const string DefaultAgent = "default_agent";
        public const string Instructions = "instructions";
    }

    /// <summary>The config with Termilly's MCP server, the helper at <paramref name="cli"/>, and what its terminal asks for.</summary>
    public static JsonObject For(string cli, string? model, bool readOnly) => Over([], cli, model, readOnly);

    /// <summary>
    /// <paramref name="config"/> (the user's own) with Termilly's part added: its MCP server beside theirs, and the model
    /// and plan agent its terminal asks for over theirs, so a read-only member stays read-only.
    /// </summary>
    public static JsonObject Over(JsonObject config, string cli, string? model, bool readOnly)
    {
        if (config[Keys.Mcp] is not JsonObject servers)
        {
            servers = [];
            config[Keys.Mcp] = servers;
        }
        servers[Server] = new JsonObject { [Keys.Type] = Keys.Local, [Keys.Command] = new JsonArray(cli, McpCommand), [Keys.Enabled] = true };
        if (!string.IsNullOrWhiteSpace(model))
        {
            config[Keys.Model] = model;
        }
        if (readOnly)
        {
            config[Keys.DefaultAgent] = PlanAgent;
        }
        return config;
    }

    /// <summary>
    /// <paramref name="config"/> with a file of instructions added after the user's own (none: as it is). One that isn't a
    /// list stays the user's, for OpenCode to say what's wrong.
    /// </summary>
    public static JsonObject Reading(JsonObject config, string? file)
    {
        if (file is null)
        {
            return config;
        }
        if (config[Keys.Instructions] is null)
        {
            config[Keys.Instructions] = new JsonArray();
        }
        (config[Keys.Instructions] as JsonArray)?.Add(file);
        return config;
    }
}
