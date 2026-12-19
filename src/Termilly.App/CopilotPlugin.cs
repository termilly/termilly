using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>
/// What the copilot shim hands GitHub Copilot (Termilly.Agent/Agents/CopilotAgent.cs): a plugin folder with Termilly's
/// hooks, one for each event Termilly listens to (HookEvents.Copilot), each running the helper as Claude Code's do
/// (termilly-hook hook 1 Stop copilot); and Termilly's MCP server. Copilot loads them for that run only (--plugin-dir,
/// --additional-mcp-config): the user's own hooks, plugins and servers stay as they are. Rewritten at every start, as
/// Claude Code's are: the app's folder may have moved.
/// </summary>
internal static class CopilotPlugin
{
    private const string Manifest = "plugin.json";
    private const string HooksFile = "hooks.json";
    private const string Name = "termilly";
    private const string Description = "Termilly's hooks: the terminal shows what Copilot does.";
    /// <summary>The hook file's format, as Copilot's own hooks have it.</summary>
    private const int HooksVersion = 1;
    private const int HookTimeoutSeconds = 5;
    /// <summary>A tool event's matcher is a pattern the whole tool name must match: every tool.</summary>
    private const string EveryTool = ".*";

    private static readonly JsonSerializerOptions Indented = new() { WriteIndented = true };

    private static class Keys
    {
        public const string Name = "name";
        public const string Version = "version";
        public const string Description = "description";
        public const string Hooks = "hooks";
        public const string Type = "type";
        public const string Command = "command";
        /// <summary>Copilot runs a hook with bash on macOS and Linux, and this with PowerShell on Windows.</summary>
        public const string PowerShell = "powershell";
        public const string Bash = "bash";
        public const string Timeout = "timeoutSec";
        public const string Matcher = "matcher";
        /// <summary>The tools of a server Copilot may use: all of them.</summary>
        public const string Tools = "tools";
        /// <summary>How long a server's tool call may take, in ms.</summary>
        public const string ToolTimeout = "timeout";
    }

    /// <summary>The plugin's version; Copilot shows it with the plugin's name.</summary>
    private const string PluginVersion = "1.0.0";

    /// <summary>Writes the plugin folder and the MCP config into <paramref name="folder"/>, for the helper at <paramref name="hookExe"/>.</summary>
    public static void Write(string folder, string hookExe)
    {
        var plugin = Path.Combine(folder, AgentFiles.CopilotPlugin);
        Directory.CreateDirectory(plugin);
        var manifest = new JsonObject
        {
            [Keys.Name] = Name, [Keys.Version] = PluginVersion, [Keys.Description] = Description, [Keys.Hooks] = HooksFile,
        };
        AppPaths.WriteAtomically(Path.Combine(plugin, Manifest), manifest.ToJsonString(Indented));
        AppPaths.WriteAtomically(Path.Combine(plugin, HooksFile), Hooks(hookExe).ToJsonString(Indented));
        AppPaths.WriteAtomically(Path.Combine(folder, AgentFiles.CopilotMcp), Mcp().ToJsonString(Indented));
    }

    /// <summary>The hook file: each event runs the helper, in PowerShell on Windows (&amp; runs a quoted path) and bash elsewhere.</summary>
    internal static JsonObject Hooks(string hookExe)
    {
        var program = hookExe.Replace('\\', '/');
        var hooks = new JsonObject();
        foreach (var (name, tools) in HookEvents.Copilot)
        {
            var words = $"{HookCommands.Hook} {AgentHooks.Version} {name} {AgentKinds.Copilot}";
            var hook = new JsonObject
            {
                [Keys.Type] = Keys.Command,
                [Keys.Bash] = $"\"{program}\" {words}",
                [Keys.PowerShell] = $"& \"{program}\" {words}",
                [Keys.Timeout] = HookTimeoutSeconds,
            };
            if (tools)
            {
                hook[Keys.Matcher] = EveryTool;
            }
            hooks[name] = new JsonArray(hook);
        }
        return new JsonObject { [Keys.Version] = HooksVersion, [Keys.Hooks] = hooks };
    }

    /// <summary>
    /// Claude Code's MCP config, which Copilot reads too, with all of the server's tools given to it. Copilot asks the
    /// user through notify_user (its ask_user is off, CopilotStarter), which waits for them far longer than Copilot's
    /// own limit on a tool call.
    /// </summary>
    internal static JsonObject Mcp()
    {
        var config = ClaudeMcpConfig.Of();
        foreach (var (_, server) in config[ClaudeMcpConfig.ServersKey]!.AsObject())
        {
            server![Keys.Tools] = new JsonArray("*");
            server[Keys.ToolTimeout] = (long)PipeTimeouts.QuestionTool.TotalMilliseconds;
        }
        return config;
    }
}
