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

    /// <summary>
    /// Some of a conversation's turns, for the preview: <paramref name="Count"/> from turn <paramref name="From"/>
    /// (answered with conversations:turns).
    /// </summary>
    internal sealed record ConversationRead(string? RequestId = null, string Agent = "", string Session = "", int From = 0, int Count = 0) : IPageMessage
    {
        public static string Type => "conversations:read";
    }

    /// <summary>
    /// The conversations of the closed terminals that ran an agent (search's Recently closed Agents), and where they have
    /// <paramref name="Text"/> (answered with conversations:ofclosed). <paramref name="Folders"/>: where they ran.
    /// </summary>
    internal sealed record ConversationsClosed(
        string? RequestId = null, IReadOnlyList<ConversationKey>? Sessions = null, IReadOnlyList<string>? Folders = null, string Text = "") : IPageMessage
    {
        public static string Type => "conversations:closed";
    }

    /// <summary>
    /// What was asked in an agent's conversation, and what it committed (answered with conversations:steps).
    /// <paramref name="Talk"/>: whole prompts, and the agent's last words to each.
    /// </summary>
    internal sealed record ConversationStepsRead(string? RequestId = null, StepsRequest? Of = null, bool Talk = false) : IPageMessage
    {
        public static string Type => "conversations:stepsread";
    }

    /// <summary>
    /// A closed agent in short, for the popup beside its row (answered with conversations:preview). <paramref name="Repo"/>: a
    /// folder of the repository it worked in, where its commits are looked up.
    /// </summary>
    internal sealed record ConversationPreviewRead(string? RequestId = null, StepsRequest? Of = null, string? Repo = null) : IPageMessage
    {
        public static string Type => "conversations:previewread";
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

    /// <summary>
    /// The closed terminals' conversations that are known. <paramref name="Ready"/>: the transcripts were read lately, so
    /// one missing isn't on this computer.
    /// </summary>
    internal sealed record ConversationsOfClosed(string? RequestId, IReadOnlyList<ClosedConversation> Found, bool Ready) : IHostMessage
    {
        public static string Type => "conversations:ofclosed";
    }

    /// <summary>The turns asked for, from <paramref name="From"/>, and how many it has in all; null when it's no longer there.</summary>
    internal sealed record ConversationTurns(string? RequestId, IReadOnlyList<ConversationTurn>? Turns, int From, int Total) : IHostMessage
    {
        public static string Type => "conversations:turns";
    }

    /// <summary>The steps asked for; null when the conversation isn't on this computer.</summary>
    internal sealed record ConversationStepsFound(string? RequestId, StepsFound? Found) : IHostMessage
    {
        public static string Type => "conversations:steps";
    }

    /// <summary>The closed agent asked for; null when its conversation isn't on this computer.</summary>
    internal sealed record ConversationPreviewFound(string? RequestId, ConversationPreview? Found) : IHostMessage
    {
        public static string Type => "conversations:preview";
    }

    /// <summary>
    /// The transcripts changed since the last search: an open search asks again. <paramref name="StillReading"/>: the
    /// first read found more and goes on; what was read before it stays as it was.
    /// </summary>
    internal sealed record ConversationsChanged(bool StillReading = false) : IHostMessage
    {
        public static string Type => "conversations:changed";
    }
}
