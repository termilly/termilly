namespace Termilly.Desktop.Messaging;

// Agent terminals named by their task (js/taskname.js): a short name asked of the terminal's own agent
// (Features/TaskNames.cs).

internal static partial class FromPage
{
    /// <summary>
    /// A name for the topic of a terminal's agent session (AgentKinds), asked after each prompt: its name so far (null
    /// before one), its last prompts oldest first, and which prompt of the session this is, so a late answer is known.
    /// </summary>
    internal sealed record TaskNameAsk(string Id = "", string? Session = null, string Agent = "", string? Name = null,
        IReadOnlyList<string>? Prompts = null, int Turn = 0) : IPageMessage
    {
        public static string Type => "taskname:ask";
    }
}

internal static partial class ToPage
{
    /// <summary>The agent's name for a terminal session's topic as of a prompt (Turn), as it answered (the page shortens it).</summary>
    internal sealed record TaskNamed(string Id, string? Session, string Name, int Turn) : IHostMessage
    {
        public static string Type => "taskname:named";
    }
}
