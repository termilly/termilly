using Termilly.Desktop.Conversations;

namespace Termilly.Desktop.Messaging;

// Past conversations with the agents (Conversations/, js/conversations.js): listed and searched in the search window,
// read for its preview, and resumed in a new terminal.

internal static partial class FromPage
{
    /// <summary>Which past conversations match (answered with conversations:found).</summary>
    internal sealed record ConversationsSearch(string? RequestId = null, ConversationQuery? Query = null) : IPageMessage
    {
        public static string Type => "conversations:search";
    }

    /// <summary>One conversation's turns, for the preview (answered with conversations:turns).</summary>
    internal sealed record ConversationRead(string? RequestId = null, string Agent = "", string Session = "") : IPageMessage
    {
        public static string Type => "conversations:read";
    }

    /// <summary>A session Termilly started (a team member's, a worker's): not one of the user's own conversations.</summary>
    internal sealed record ConversationOwn(string Agent = "", string Session = "") : IPageMessage
    {
        public static string Type => "conversations:own";
    }
}

internal static partial class ToPage
{
    /// <summary>
    /// The conversations a search found. <paramref name="Ready"/>: the transcripts were read since the start; until
    /// then the list may miss some, and conversations:changed follows.
    /// </summary>
    internal sealed record ConversationsFound(string? RequestId, ConversationResults Results, bool Ready) : IHostMessage
    {
        public static string Type => "conversations:found";
    }

    /// <summary>A conversation's turns; null when it's no longer there.</summary>
    internal sealed record ConversationTurns(string? RequestId, Conversation? Conversation) : IHostMessage
    {
        public static string Type => "conversations:turns";
    }

    /// <summary>The transcripts changed since the last search: an open search asks again.</summary>
    internal sealed record ConversationsChanged : IHostMessage
    {
        public static string Type => "conversations:changed";
    }
}
