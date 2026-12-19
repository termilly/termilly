namespace Termilly.Agent;

/// <summary>
/// What Claude Code gets: Termilly's hooks (--settings) and, when Termilly wrote it, its MCP server (--mcp-config, the
/// file next to the settings), so its tools are there without `claude mcp add`. --mcp-config takes any number of
/// files, so it comes first: --settings, which takes one, ends its list, and the user's own prompt or subcommand after
/// it isn't read as another config.
/// </summary>
internal sealed class ClaudeStarter : IAgentStarter
{
    public IReadOnlyList<string> Arguments(AgentLaunch launch)
    {
        var args = new List<string>();
        var mcp = Path.Combine(Path.GetDirectoryName(launch.Settings) ?? "", AgentFiles.ClaudeMcp);
        if (File.Exists(mcp))
        {
            args.Add("--mcp-config");
            args.Add(mcp);
        }
        args.Add("--settings");
        args.Add(launch.Settings);
        return args;
    }
}

/// <summary>Termilly's events are Claude Code's own: they're passed on as they come.</summary>
internal sealed class ClaudeEvents : IAgentEvents
{
    public AgentHookEvent Read(string hookEvent, string? payload) => new(hookEvent, payload);
}
