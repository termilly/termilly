namespace Termilly.Agent;

/// <summary>
/// The guides (js/guidesatstart.js) of an agent that has no hooks to get them with: Termilly is asked as the agent starts,
/// and they're written to a file of this terminal's, which the agent's config names.
/// </summary>
internal static class GuidesFile
{
    /// <summary>The file, written; null when there are no guides, Termilly doesn't answer or it can't be written.</summary>
    public static string? Write(AgentLaunch launch)
    {
        var pane = Environment.GetEnvironmentVariable(Protocol.PaneVariable);
        var pipe = Environment.GetEnvironmentVariable(Protocol.PipeVariable);
        if (string.IsNullOrEmpty(pane) || string.IsNullOrEmpty(pipe)
            || AgentFiles.GuidesFile(Path.Combine(Path.GetDirectoryName(launch.Settings) ?? "", AgentFiles.Guides), pane) is not { } file)
        {
            return null;
        }
        var reply = Protocol.Send(pipe, Protocol.Message(pane, HookEvents.Guides, null, AgentKinds.OpenCode), PipeTimeouts.StartGuides);
        return HookReplies.ContextOf(reply) is { } text ? Write(file, text) : null;
    }

    private static string? Write(string file, string text)
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(file)!);
            File.WriteAllText(file, text);
            return file;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return null; // the agent starts all the same, without them
        }
    }
}
