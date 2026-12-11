namespace Termilly.Agent;

/// <summary>
/// What a hook prints for the agent to read. Only Claude Code's PermissionRequest in a terminal that allows everything
/// prints anything: its allow decision, so Claude runs the command without asking. Everything else prints nothing, as
/// some events read stdout as instructions.
/// </summary>
internal static class HookDecision
{
    /// <summary>Claude Code's answer to a PermissionRequest hook: run it (code.claude.com/docs/en/hooks, PermissionRequest).</summary>
    public const string ClaudeAllow =
        "{\"hookSpecificOutput\":{\"hookEventName\":\"" + HookEvents.PermissionRequest + "\",\"decision\":{\"behavior\":\"allow\"}}}";

    /// <summary>What to print for <paramref name="hookEvent"/> after Termilly answered <paramref name="reply"/>; null for nothing.</summary>
    public static string? For(string agent, string hookEvent, string? reply) =>
        agent == AgentKinds.Claude && hookEvent == HookEvents.PermissionRequest && reply?.Contains(HookReplies.AllowMark) == true
            ? ClaudeAllow
            : null;
}
