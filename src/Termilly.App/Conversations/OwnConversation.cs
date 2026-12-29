using System.IO;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Conversations;

/// <summary>
/// Which conversation is asked, and which part of it is its own. One copied from another chat has that one's prompts
/// too, with their own times: <paramref name="Since"/> is when its own began, when that was kept. Otherwise a
/// conversation that began outside <paramref name="Worktree"/>, the terminal's own, was copied into it as the terminal
/// opened (<paramref name="Opened"/>).
/// </summary>
internal sealed record StepsRequest(string Agent, string Session, string? Folder, string? Worktree, long? Since, long? Opened);

/// <summary>A conversation without what it was copied from: its turns, and the steps they don't say (commits, stops).</summary>
internal sealed record OwnConversation(IReadOnlyList<ConversationTurn> Turns, IReadOnlyList<ConversationStep> BesideTurns)
{
    private const string Interrupted = "[Request interrupted";
    /// <summary>How Claude Code starts the summary it goes on from when a conversation grew too long.</summary>
    private const string Continued = "This session is being continued from a previous conversation";

    /// <summary>Reads it from the agent's own files; null when it isn't on this computer.</summary>
    public static OwnConversation? Read(Func<IReadOnlyList<IConversationSource>> sources, StepsRequest request)
    {
        try
        {
            if (sources().Locate(request.Agent, request.Session, request.Folder) is not { } found || found.Source.Read(found.File) is not { } conversation)
            {
                return null;
            }
            var from = From(request, conversation.Info.Folder);
            return new OwnConversation(
                [.. conversation.Turns.Where(t => (t.At ?? long.MaxValue) >= from)],
                [.. found.Source.StepsBesideTurns(found.File).Where(s => (s.At ?? long.MaxValue) >= from)]);
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            return null;
        }
    }

    /// <summary>Whether a turn says that the user stopped the agent.</summary>
    public static bool IsStop(ConversationTurn turn) => turn.Who == Speaker.You && turn.Text.StartsWith(Interrupted, StringComparison.Ordinal);

    /// <summary>Whether a turn is something the user asked: not a stop, nor a summary the agent goes on from.</summary>
    public static bool IsPrompt(ConversationTurn turn) =>
        turn.Who == Speaker.You && !IsStop(turn) && !turn.Text.StartsWith(Continued, StringComparison.Ordinal);

    private static long From(StepsRequest request, string? began)
    {
        if (request.Since is { } since)
        {
            return since;
        }
        var copied = request.Worktree is { } worktree && began is not null && !FolderNames.Same(Path.GetFullPath(began), Path.GetFullPath(worktree));
        return copied ? request.Opened ?? long.MinValue : long.MinValue;
    }
}
