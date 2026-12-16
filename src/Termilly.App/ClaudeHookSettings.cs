using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>
/// The Claude Code settings that add Termilly's hooks (and optionally its status line): the file the claude shim
/// passes with --settings on this PC, and the one installed on servers (RemoteIntegration).
/// </summary>
internal static class ClaudeHookSettings
{
    /// <summary>How long Claude Code lets one of Termilly's hooks run.</summary>
    private const int HookTimeoutSeconds = 5;
    /// <summary>A tool event's matcher for every tool.</summary>
    private const string EveryTool = "*";
    /// <summary>The user's own status line settings that Termilly's status line keeps.</summary>
    private static readonly string[] CopiedFromTheirs = ["padding", "refreshInterval"];
    private static readonly JsonSerializerOptions Indented = new() { WriteIndented = true };

    /// <summary>The keys of Claude Code's settings written.</summary>
    private static class Keys
    {
        public const string Hooks = "hooks";
        public const string StatusLine = "statusLine";
        public const string Type = "type";
        public const string Command = "command";
        public const string Timeout = "timeout";
        public const string Matcher = "matcher";
        public const string View = "tui";
        public const string Theme = "theme";
    }

    /// <summary>Claude Code's classic view (its "tui" setting), drawn in the terminal's scrollback.</summary>
    private const string ClassicView = "default";

    /// <summary>
    /// Claude Code's themes drawn in the terminal's own colours: its text then takes the terminal's text colour and
    /// brightness, as the Chat view's does. Its other themes write exact colours the terminal can't change.
    /// </summary>
    private static class AnsiTheme
    {
        public const string Dark = "dark-ansi";
        public const string Light = "light-ansi";
    }

    /// <summary>The user's theme values that only pick light or dark, which the ANSI theme of the window's mode replaces.</summary>
    private static readonly HashSet<string> PlainThemes = ["dark", "light", "auto"];

    /// <summary>
    /// Writes the Claude Code settings file the shim passes with --settings. Claude Code runs hooks through Git
    /// Bash where it can, so the path uses forward slashes, which cmd accepts too.
    /// </summary>
    /// <remarks>
    /// With <paramref name="statusLine"/>, Termilly's status line too (Termilly.Agent/StatusLine.cs): it passes the plan's
    /// usage limits on and then runs the user's own status line, so theirs still shows. Its padding and refresh interval
    /// are copied from the user's settings (<paramref name="userSettings"/>, ~/.claude/settings.json).
    /// Claude Code's classic view too, unless the user picked a view there: its fullscreen one draws on the alternate
    /// screen, which has no scrollback, so the terminal can't scroll back or keep its output (--settings wins over theirs).
    /// With <paramref name="lightWindow"/>, Claude Code's ANSI theme of that mode, unless the user picked a theme beyond
    /// light or dark (a colour-blind one, say).
    /// </remarks>
    public static void Write(string path, string hookExe, bool statusLine = false, string? userSettings = null, bool? lightWindow = null)
    {
        var settings = new JsonObject { [Keys.Hooks] = Hooks($"\"{hookExe.Replace('\\', '/')}\" {HookCommands.Hook} {AgentHooks.Version}") };
        var theirs = Read(userSettings);
        if (theirs?[Keys.View] is null)
        {
            settings[Keys.View] = ClassicView;
        }
        var theirTheme = theirs?[Keys.Theme] is JsonValue theme && theme.TryGetValue<string>(out var picked) ? picked : null;
        if (lightWindow is { } light && (theirTheme is null || PlainThemes.Contains(theirTheme)))
        {
            settings[Keys.Theme] = light ? AnsiTheme.Light : AnsiTheme.Dark;
        }
        if (statusLine)
        {
            var line = new JsonObject { [Keys.Type] = Keys.Command, [Keys.Command] = $"\"{hookExe.Replace('\\', '/')}\" {HookCommands.StatusLine} {AgentHooks.Version}" };
            if (theirs?[Keys.StatusLine] is JsonObject theirLine)
            {
                foreach (var name in CopiedFromTheirs)
                {
                    if (theirLine[name] is JsonValue value)
                    {
                        line[name] = value.DeepClone();
                    }
                }
            }
            settings[Keys.StatusLine] = line;
        }
        AppPaths.WriteAtomically(path, settings.ToJsonString(Indented));
    }

    /// <summary>The user's own Claude Code settings, or null when there are none or they can't be read.</summary>
    private static JsonObject? Read(string? userSettings)
    {
        try
        {
            return userSettings is not null && File.Exists(userSettings) ? JsonNode.Parse(File.ReadAllText(userSettings)) as JsonObject : null;
        }
        catch (Exception e) when (Storage.IsFileError(e) || e is JsonException)
        {
            return null;
        }
    }

    /// <summary>
    /// The settings file for Claude Code on a remote host (see RemoteIntegration): the same hooks, run by
    /// ~/.termilly/termilly-hook.sh, which reports them through the terminal instead of the pipe. With
    /// <paramref name="statusLine"/>, its status line too, which reports the session's limits, context and cost the same
    /// way and runs the user's own status line. It needs python3 to read the user's, so a host without it gets the file
    /// without (the claude function picks), and keeps the status line it had.
    /// </summary>
    public static string ForRemote(bool statusLine = true)
    {
        const string Script = "\"$HOME/.termilly/termilly-hook.sh\"";
        var settings = new JsonObject { [Keys.Hooks] = Hooks($"{Script} {HookCommands.Hook} {AgentHooks.Version}") };
        if (statusLine)
        {
            settings[Keys.StatusLine] = new JsonObject { [Keys.Type] = Keys.Command, [Keys.Command] = $"{Script} {HookCommands.StatusLine} {AgentHooks.Version}" };
        }
        return settings.ToJsonString(Indented);
    }

    /// <summary>A hooks section with <paramref name="command"/> plus the event's name for every event Termilly listens to.</summary>
    private static JsonObject Hooks(string command)
    {
        var hooks = new JsonObject();
        foreach (var (name, tools) in HookEvents.Claude)
        {
            var entry = new JsonObject
            {
                [Keys.Hooks] = new JsonArray(new JsonObject { [Keys.Type] = Keys.Command, [Keys.Command] = $"{command} {name}", [Keys.Timeout] = HookTimeoutSeconds }),
            };
            if (tools)
            {
                entry[Keys.Matcher] = EveryTool;
            }
            hooks[name] = new JsonArray(entry);
        }
        return hooks;
    }
}
