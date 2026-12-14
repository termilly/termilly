namespace Termilly.Agent;

/// <summary>
/// What a hook prints for the agent to read. Only a PermissionRequest in a terminal that allows everything prints
/// anything: the agent's own allow decision (AgentDefinition.PermissionAllow), so it runs the command without asking.
/// Everything else prints nothing, as some events read stdout as instructions.
/// </summary>
internal static class HookDecision
{
    /// <summary>What to print for <paramref name="hookEvent"/> after Termilly answered <paramref name="reply"/>; null for nothing.</summary>
    public static string? For(string agent, string hookEvent, string? reply) =>
        hookEvent == HookEvents.PermissionRequest && reply?.Contains(HookReplies.AllowMark) == true
            ? AgentDefinitions.Named(agent)?.PermissionAllow
            : null;
}
