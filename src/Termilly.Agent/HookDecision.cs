namespace Termilly.Agent;

/// <summary>
/// What a hook prints for the agent to read: for a PermissionRequest in a terminal that allows everything, the agent's own
/// allow decision (AgentDefinition.PermissionAllow), so it runs the command without asking; and as a session starts or
/// takes a prompt, the guides Termilly answered with (AgentDefinition.Context).
/// Everything else prints nothing, as some events read stdout as instructions.
/// </summary>
internal static class HookDecision
{
    /// <summary>What to print for <paramref name="hookEvent"/> after Termilly answered <paramref name="reply"/>; null for nothing.</summary>
    public static string? For(string agent, string hookEvent, string? reply) =>
        hookEvent switch
        {
            HookEvents.PermissionRequest when reply?.Contains(HookReplies.AllowMark) == true => AgentDefinitions.Named(agent)?.PermissionAllow,
            HookEvents.SessionStart or HookEvents.UserPromptSubmit when HookReplies.ContextOf(reply) is { } text => AgentDefinitions.Named(agent)?.Context?.Invoke(hookEvent, text),
            _ => null,
        };
}
