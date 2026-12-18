using System.Text.Json;
using System.Text.Json.Nodes;

namespace Termilly.Agent;

/// <summary>
/// What GitHub Copilot gets, for this run only: Termilly's hooks as a plugin (--plugin-dir, the folder the app writes next
/// to the settings) and Termilly's MCP server (--additional-mcp-config), whose tools it may use without asking, as Claude
/// Code and Codex do: they guard themselves. Copilot's own commands (login, update, mcp) get nothing; they run no session.
/// </summary>
/// <param name="exists">Whether a file or folder is there.</param>
internal sealed class CopilotStarter(Func<string, bool> exists) : IAgentStarter
{
    private const string PluginOption = "--plugin-dir";
    private const string McpOption = "--additional-mcp-config";
    /// <summary>Copilot reads the MCP option's value from a file when it starts with this.</summary>
    private const string FileMark = "@";
    private const string AllowOption = "--allow-tool";
    /// <summary>Turns off Copilot's own ask_user (Copilot 1.0.128): it asks with Termilly's notify_user instead.</summary>
    private const string NoAskUser = "--no-ask-user";

    /// <summary>The name Termilly's MCP server has in Copilot's config, which also allows all of its tools as a rule.</summary>
    internal const string McpServer = "termilly";

    /// <summary>Copilot's commands, which run no session (copilot help).</summary>
    private static readonly HashSet<string> Commands =
    [
        "app", "login", "help", "init", "config", "update", "version", "workflow", "sessions", "memories", "plugin", "mcp",
        "skill", "instruction", "lsp", "sandbox", "completion",
    ];

    /// <summary>The one the helper uses: the files on this computer.</summary>
    public static CopilotStarter ForThisUser() => new(path => File.Exists(path) || Directory.Exists(path));

    public IReadOnlyList<string> Arguments(AgentLaunch launch)
    {
        if ((launch.UserArguments ?? []).FirstOrDefault(a => !a.StartsWith('-')) is { } first && Commands.Contains(first))
        {
            return [];
        }
        var folder = Path.GetDirectoryName(launch.Settings) ?? "";
        var args = new List<string>();
        var plugin = Path.Combine(folder, AgentFiles.CopilotPlugin);
        if (exists(plugin))
        {
            args.AddRange([PluginOption, plugin]);
        }
        var mcp = Path.Combine(folder, AgentFiles.CopilotMcp);
        if (exists(mcp))
        {
            args.AddRange([McpOption, FileMark + mcp, AllowOption, McpServer]);
            // Its questions go through Termilly's notify_user, so the Chat, the notification center and the phone
            // get them whole, however Copilot would draw its own. The Chat still reads a form on the screen.
            if (!(launch.UserArguments ?? []).Contains(NoAskUser))
            {
                args.Add(NoAskUser);
            }
        }
        return args;
    }
}

/// <summary>
/// Copilot's events have Claude Code's names and fields, but for PermissionRequest, which keeps Copilot's own (toolName,
/// sessionId): it gets Claude Code's here. A subagent's own events are left out, as Codex's are.
/// </summary>
internal sealed class CopilotEvents : IAgentEvents
{
    /// <summary>Copilot's PermissionRequest fields, and the Claude Code field each one is.</summary>
    private static readonly (string Theirs, string Ours)[] PermissionFields =
    [
        ("sessionId", "session_id"), ("toolName", "tool_name"), ("toolInput", "tool_input"),
    ];

    /// <summary>The field that names the event, as Claude Code's payloads have it.</summary>
    private const string EventField = "hook_event_name";

    public AgentHookEvent? Read(string hookEvent, string? payload)
    {
        if (Protocol.HasSubagent(payload))
        {
            return null;
        }
        if (hookEvent != HookEvents.PermissionRequest)
        {
            return new(hookEvent, payload);
        }
        var fields = ClaudeFields(payload);
        return IsTermillysTool(fields) ? null : new(hookEvent, fields);
    }

    /// <summary>
    /// Whether a PermissionRequest is for one of Termilly's own MCP tools. Copilot runs the hook even for tools it may use
    /// without asking, and never asks for these, so passing it on would show an Allow card beside each question.
    /// </summary>
    private static bool IsTermillysTool(string? payload)
    {
        try
        {
            return payload is not null && JsonNode.Parse(payload) is JsonObject fields
                && fields["tool_name"] is JsonValue name && name.TryGetValue(out string? tool)
                && tool.StartsWith(CopilotStarter.McpServer + "/", StringComparison.Ordinal);
        }
        catch (JsonException)
        {
            return false;
        }
    }

    /// <summary>A PermissionRequest's payload with Claude Code's fields in place of Copilot's; as it came when it isn't JSON.</summary>
    internal static string? ClaudeFields(string? payload)
    {
        JsonObject? fields;
        try
        {
            fields = payload is null ? null : JsonNode.Parse(payload) as JsonObject;
        }
        catch (JsonException)
        {
            return payload;
        }
        if (fields is null)
        {
            return payload;
        }
        foreach (var (theirs, ours) in PermissionFields)
        {
            if (fields[theirs] is { } value && fields[ours] is null)
            {
                fields.Remove(theirs);
                fields[ours] = value;
            }
        }
        fields[EventField] = HookEvents.PermissionRequest;
        return fields.ToJsonString();
    }
}
