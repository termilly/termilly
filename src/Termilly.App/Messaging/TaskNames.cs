namespace Termilly.Desktop.Messaging;

// Agent terminals named by their task (js/taskname.js): a short name asked of the terminal's own agent
// (Features/TaskNames.cs).

internal static partial class FromPage
{
    /// <summary>A name for the task in a terminal, from the first prompt of its agent's session (AgentKinds).</summary>
    internal sealed record TaskNameAsk(string Id = "", string? Session = null, string Agent = "", string Prompt = "") : IPageMessage
    {
        public static string Type => "taskname:ask";
    }
}

internal static partial class ToPage
{
    /// <summary>The agent's name for the task in a terminal's session, as it answered (the page shortens it).</summary>
    internal sealed record TaskNamed(string Id, string? Session, string Name) : IHostMessage
    {
        public static string Type => "taskname:named";
    }
}
