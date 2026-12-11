using System.Text;

namespace Termilly.Agent;

/// <summary>
/// What Codex gets: Termilly's hooks and MCP server, and the hooks' program in a variable. From Codex 0.175, which takes
/// only a few old keys with -c and drops the rest (hooks among them), as a profile file of Termilly's own in Codex's
/// config folder (-p termilly); before it, and where that can't be used, as -c values.
/// </summary>
internal sealed class CodexStarter(ICodexInstall install) : IAgentStarter
{
    /// <summary>Codex's option that sets one config value for this run.</summary>
    private const string ConfigOption = "-c";

    /// <summary>Codex's option that lays a profile file (CODEX_HOME/name.config.toml) over the user's config.</summary>
    private const string ProfileOption = "-p";
    private const string ProfileLongOption = "--profile";

    /// <summary>Termilly's profile: its file, termilly.config.toml, holds the same settings the -c values give.</summary>
    internal const string ProfileName = "termilly";
    private const string ProfileFileEnd = ".config.toml";

    /// <summary>The first Codex that reads -p as a profile file, and drops hooks given with -c.</summary>
    private static readonly Version ProfilesSince = new(0, 175, 0);

    /// <summary>What the profile file starts with, so whoever opens it knows where it's from.</summary>
    private const string ProfileHeader = "# Termilly's settings for Codex in its terminals (hooks, MCP server). Termilly rewrites this file; edits are lost.";

    /// <summary>The termilly MCP server's name in Codex's config, which Codex puts before its tools' names.</summary>
    private const string CodexMcpServer = "termilly";

    /// <summary>How long Codex lets one of Termilly's hooks run (Interrupt's limit is 3 seconds).</summary>
    private const int CodexHookTimeoutSeconds = 3;

    /// <summary>How long a termilly tool may take: a question for the user (notify_user) waits the longest.</summary>
    private static readonly int CodexToolTimeoutSeconds = (int)PipeTimeouts.Question.TotalSeconds + 10;

    /// <summary>
    /// The -c values that add Termilly's hooks and MCP server to Codex for this run: a hook for each event Termilly
    /// listens to, running the helper (termilly-hook hook 1 SessionStart codex). Codex asks once whether to trust
    /// hooks it hasn't seen, and remembers each by its exact definition. So a definition must be the same from run to
    /// run, and from one Termilly to the next: with the helper's path in it, every place Termilly ran from (an update's
    /// new folder, a build of one's own) made them hooks Codex hadn't seen, to review again. The helper is named by a
    /// variable instead (<see cref="Protocol.HookProgramVariable"/>, which the shim sets to its path for this Codex).
    /// Codex runs a hook's command with PowerShell on Windows (a program in a variable needs &amp; there) and sh elsewhere.
    /// </summary>
    /// <remarks>
    /// On Windows npm installs Codex as codex.cmd, and cmd reads the arguments again: a double quote in one ends its
    /// quoting there and lets cmd run what follows an &amp;. So the values have no double quotes at all (TOML's literal
    /// strings), and each arrives as one quoted argument cmd leaves alone.
    /// </remarks>
    public IReadOnlyList<string> Arguments(AgentLaunch launch)
    {
        var values = ConfigValues(launch);
        var own = launch.UserArguments ?? [];
        if (launch.Agent is { } codex && TakesProfile(own) && !HasOwnProfile(own) && install.VersionOf(codex) >= ProfilesSince
            && install.Write(Path.Combine(install.Home, ProfileName + ProfileFileEnd), string.Join('\n', [ProfileHeader, .. values]) + '\n'))
        {
            return [ProfileOption, ProfileName];
        }
        return [.. values.SelectMany(value => new[] { ConfigOption, value })];
    }

    /// <summary>Where Codex's options end: what follows is its prompt's words, whatever they look like.</summary>
    private const string EndOfOptions = "--";

    /// <summary>
    /// Codex's commands that take -p (the sessions: a new one, exec, resume, fork, review). Its others (login, update,
    /// features) refuse it, and have no hooks to run: they get the -c values, as before.
    /// </summary>
    private static readonly HashSet<string> ProfileCommands = ["exec", "e", "resume", "fork", "review"];
    private static readonly HashSet<string> OtherCommands =
    [
        "agents", "login", "logout", "mcp", "plugin", "app-server", "remote-control", "app", "completion", "update",
        "doctor", "sandbox", "debug", "archive", "delete", "migrate-rollouts", "migrate-nfs-db", "unarchive",
        "exec-server", "features", "help",
    ];

    /// <summary>Whether this run of Codex takes -p: a session, or a prompt (a first word that names no command of its).</summary>
    private static bool TakesProfile(IReadOnlyList<string> args) =>
        args.FirstOrDefault(a => !a.StartsWith('-')) is not { } first || ProfileCommands.Contains(first) || !OtherCommands.Contains(first);

    /// <summary>
    /// Whether the user picked a profile of their own (-p work, --profile=work), before the end of the options: Codex
    /// takes one, so Termilly's gives way, with the -c values in its place.
    /// </summary>
    private static bool HasOwnProfile(IReadOnlyList<string> args) => args.TakeWhile(a => a != EndOfOptions).Any(a =>
        a == ProfileOption || a == ProfileLongOption || a.StartsWith(ProfileLongOption + '=', StringComparison.Ordinal)
        || (a.StartsWith(ProfileOption, StringComparison.Ordinal) && !a.StartsWith(EndOfOptions, StringComparison.Ordinal)));

    /// <summary>Termilly's settings for Codex as config lines (key=value), each also a -c value.</summary>
    private static List<string> ConfigValues(AgentLaunch launch)
    {
        var program = launch.Windows ? $"& $env:{Protocol.HookProgramVariable}" : $"\"${Protocol.HookProgramVariable}\"";
        var args = new List<string>();
        foreach (var (name, tools) in HookEvents.Codex)
        {
            var command = $"{program} {HookCommands.Hook} {Protocol.Version} {name} {AgentKinds.Codex}";
            var matcher = tools ? "matcher='*'," : "";
            args.Add($"hooks.{name}=[{{{matcher}hooks=[{{type='command',command={Toml(command)},timeout={CodexHookTimeoutSeconds}}}]}}]");
        }
        // Codex passes MCP servers only the variables named: these say which terminal and Termilly window it's in, and
        // whether it's a team member's (without that one a Codex member got no team tools, and couldn't report). Its tools
        // are approved, as Claude Code uses them: they guard themselves (typing into a terminal or running something works
        // only when Termilly's Settings allow it), so Codex asking first on each was a question with no new answer.
        args.Add($"mcp_servers.{CodexMcpServer}={{command={Toml(launch.CliProgram)},args=['{AgentCommands.Mcp}']," +
            $"env_vars=['{Protocol.PaneVariable}','{Protocol.PipeVariable}','{TerminalEnvironment.TeamMember}','{TerminalEnvironment.Worker}'],tool_timeout_sec={CodexToolTimeoutSeconds}," +
            $"default_tools_approval_mode='{CodexApproveTools}'}}");
        // Inline, as Claude Code is, rather than on the alternate screen: there Codex takes the mouse, so Termilly's
        // right-click menu, its file and web links, selecting and the scrollback (searching it, history) didn't work.
        // A -c of the user's own after these still wins.
        args.Add($"{CodexAltScreen}='{CodexAltScreenNever}'");
        return args;
    }

    /// <summary>Its hooks name the helper by this variable, which Codex hands on to them with the rest of its environment.</summary>
    public IReadOnlyDictionary<string, string> Variables(AgentLaunch launch) =>
        new Dictionary<string, string> { [Protocol.HookProgramVariable] = launch.HookProgram };

    /// <summary>Codex's MCP approval mode (auto, prompt, writes, approve) that runs a server's tools without asking.</summary>
    private const string CodexApproveTools = "approve";

    /// <summary>Codex's setting for the alternate screen (auto, always, never), and the value that keeps it inline.</summary>
    private const string CodexAltScreen = "tui.alternate_screen";
    private const string CodexAltScreenNever = "never";

    /// <summary>The quotes of TOML's multi-line literal string, which takes any text but three of them in a row.</summary>
    private const string LiteralQuotes = "'''";

    /// <summary>
    /// <paramref name="text"/> as a TOML string without double quotes: a literal string ('...', no escapes), or a
    /// multi-line literal one ('''...''') when it has single quotes. A text with three in a row (no real path has them)
    /// needs a basic string, double quotes and all.
    /// </summary>
    private static string Toml(string text)
    {
        if (!text.Contains('\'') && !text.Contains('\n'))
        {
            return $"'{text}'";
        }
        if (!text.Contains(LiteralQuotes) && !text.StartsWith('\n') && !text.EndsWith("''"))
        {
            return LiteralQuotes + text + LiteralQuotes;
        }
        var s = new StringBuilder("\"");
        foreach (var c in text)
        {
            s.Append(c switch
            {
                '"' => "\\\"",
                '\\' => "\\\\",
                < ' ' => $"\\u{(int)c:X4}",
                _ => c.ToString(),
            });
        }
        return s.Append('"').ToString();
    }
}

/// <summary>Codex's events have Claude Code's names and fields; only its subagents' are left out.</summary>
internal sealed class CodexEvents : IAgentEvents
{
    /// <summary>
    /// Null for a subagent's own event: Codex reports a subagent's start and tools with the subagent's id, and its session
    /// is the subagent's thread. Termilly shows Codex's subagents in no way yet, and taken as the terminal's they would
    /// say the agent waits (its SessionStart) and give the terminal a session that isn't the one to resume.
    /// </summary>
    public AgentHookEvent? Read(string hookEvent, string? payload) => Protocol.HasSubagent(payload) ? null : new(hookEvent, payload);
}
