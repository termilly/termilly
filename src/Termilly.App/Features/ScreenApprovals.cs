using Termilly.Desktop.Messaging;

namespace Termilly.Desktop.Features;

/// <summary>
/// Approvals an agent asks with no hook (AgentDefinition.AsksOnScreen: Codex 0.177's code mode, Copilot's path access), as the page reads them
/// off the terminal's screen: heard as the PermissionRequest its hook would have sent, then as its work going on once
/// the approval has gone, so the Chat card, the notification center and "Allow everything" follow them as they do a hook's.
/// </summary>
internal sealed class ScreenApprovalsHandler(AgentMonitor agents) : IMessageHandler
{
    public void Register(MessageRouter router) =>
        router.On<FromPage.ScreenAsked>(m =>
        {
            if (ScreenApprovals.EventOf(m) is { } e)
            {
                agents.OnScreenEvent(e);
            }
        });
}

/// <summary>What an approval read off the screen is, as a hook's event.</summary>
internal static class ScreenApprovals
{
    /// <summary>
    /// The event an approval read off the screen stands for; null from an agent whose hooks report its approvals
    /// themselves, or with a command too long to be one the agent asks about.
    /// </summary>
    public static AgentEvent? EventOf(FromPage.ScreenAsked m)
    {
        if (string.IsNullOrEmpty(m.Id) || AgentDefinitions.Find(m.Agent) is not { AsksOnScreen: true } agent ||
            m.Command?.Length > Termilly.Shared.HookMessage.MaxAskedCommand)
        {
            return null;
        }
        // Gone: the agent works on (PostToolUse), and no tool is named, so nothing takes it for a command that ran.
        return m.Asking
            ? new AgentEvent(m.Id, HookEvents.PermissionRequest, m.Session, ClaudeTools.Bash, null, null, Agent: agent.Id, Command: m.Command)
            : new AgentEvent(m.Id, HookEvents.PostToolUse, m.Session, null, null, null, Agent: agent.Id);
    }
}
