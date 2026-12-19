using System.Text.Json.Nodes;

namespace Termilly.Agent;

/// <summary>
/// The shell command the agent asks the user to allow, passed whole for the permission dialog. The dialog could only
/// read it off the screen otherwise, where the terminal breaks its long lines and drops spaces at their ends. Any other
/// event passes only the program a command runs (ActivityTarget).
/// </summary>
internal static partial class Protocol
{
    /// <summary>A PermissionRequest for a shell tool: its command, exactly, or nothing when it's too long to pass whole.</summary>
    private static void AddAskedCommand(JsonObject message, JsonObject? payload, string hookEvent, string? tool)
    {
        if (hookEvent == HookEvents.PermissionRequest && tool is not null && ClaudeTools.ShellTools.Contains(tool))
        {
            message[HookMessage.Fields.Command] = Text(payload?[Payload.ToolInput] as JsonObject, Input.Command, HookMessage.MaxAskedCommand, cut: false);
        }
    }
}
