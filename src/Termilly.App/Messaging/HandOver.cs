using Termilly.Desktop.Conversations;

namespace Termilly.Desktop.Messaging;

// Copying a chat's conversation, and handing it to another agent (js/chatcopy.js, js/handover.js): what was said in it, as
// it is now, and copies the agent's own command can't make.

internal static partial class FromPage
{
    /// <summary>
    /// The newest turns of an agent's conversation: those from its <paramref name="Prompts"/>th last prompt on (answered
    /// with handover:recent). <paramref name="Folder"/>: where the agent works, which OpenCode finds it by.
    /// </summary>
    internal sealed record HandOverRecent(string? RequestId = null, string Agent = "", string Session = "", string? Folder = null, int Prompts = 0) : IPageMessage
    {
        public static string Type => "handover:recent";
    }

    /// <summary>
    /// A part of a conversation as text, 1 the newest, of its first <paramref name="Turns"/> turns (0: all of them;
    /// answered with handover:part).
    /// </summary>
    internal sealed record HandOverPart(string? RequestId = null, string Agent = "", string Session = "", string? Folder = null, int Turns = 0, int Part = 1) : IPageMessage
    {
        public static string Type => "handover:part";
    }

    /// <summary>
    /// Copies a conversation where the agent keeps it: up to the prompt whose line in the chat is
    /// <paramref name="Before"/>, or all of it (answered with handover:copied). <paramref name="Folder"/>: where the copy
    /// goes on.
    /// </summary>
    internal sealed record ConversationCopy(string? RequestId = null, string Agent = "", string Session = "", string? Folder = null, string? Before = null) : IPageMessage
    {
        public static string Type => "handover:copy";
    }
}

internal static partial class ToPage
{
    /// <summary>
    /// The turns asked for, how many it has in all, and why there are none (<paramref name="Problem"/>; null also for a
    /// conversation in which nothing was asked yet).
    /// </summary>
    internal sealed record HandOverRecentTurns(string? RequestId, IReadOnlyList<ConversationTurn> Turns, int Total, string? Problem) : IHostMessage
    {
        public static string Type => "handover:recentturns";
    }

    /// <summary>The part asked for, and how many there are; empty when it has no such part.</summary>
    internal sealed record HandOverPartText(string? RequestId, string Text, int Parts, string? Problem) : IHostMessage
    {
        public static string Type => "handover:parttext";
    }

    /// <summary>The copy's session; null with no problem when nothing came before that prompt.</summary>
    internal sealed record ConversationCopied(string? RequestId, string? Session, string? Problem) : IHostMessage
    {
        public static string Type => "handover:copied";
    }
}
