using System.IO;
using System.Text.RegularExpressions;
using Termilly.Desktop.Features;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Conversations;

/// <summary>What a step of a conversation is.</summary>
internal static class ConversationStepKinds
{
    public const string Prompt = "prompt";
    public const string Commit = "commit";
    /// <summary>The user stopped the agent.</summary>
    public const string Stopped = "stopped";
    public static readonly IReadOnlyList<string> All = [Prompt, Commit, Stopped];
}

/// <summary>One step: a prompt's first line, a commit's, or a stop (no words).</summary>
internal sealed record ConversationStep(string Kind, string Text, long? At);

/// <summary>
/// Which steps are asked. A conversation copied from another chat has that one's prompts too, with their own times:
/// <paramref name="Since"/> is when its own began, when that was kept. Otherwise a conversation that began outside
/// <paramref name="Worktree"/>, the terminal's own, was copied into it as the terminal opened (<paramref name="Opened"/>).
/// </summary>
internal sealed record StepsRequest(string Agent, string Session, string? Folder, string? Worktree, long? Since, long? Opened);

/// <summary>The newest steps of a conversation, oldest first, and how many it has in all.</summary>
internal sealed record StepsFound(IReadOnlyList<ConversationStep> Steps, int Total);

/// <summary>What was asked of a past agent and what it committed, oldest first.</summary>
internal interface IConversationSteps
{
    /// <summary>The newest steps; null when the conversation isn't found on this computer.</summary>
    StepsFound? Read(StepsRequest request);
}

/// <summary>Reads the steps from the agent's own files, for one conversation at a time (<paramref name="sources"/> as in CurrentConversations).</summary>
internal sealed partial class ConversationSteps(Func<IReadOnlyList<IConversationSource>> sources) : IConversationSteps
{
    /// <summary>The newest steps given, at most.</summary>
    public const int MostSteps = 200;
    /// <summary>A step's text is cut to this: a row shows its start, its tooltip all of this.</summary>
    public const int MostText = 200;

    private const string Interrupted = "[Request interrupted";
    /// <summary>How Claude Code starts the summary it goes on from when a conversation grew too long.</summary>
    private const string Continued = "This session is being continued from a previous conversation";

    public StepsFound? Read(StepsRequest request)
    {
        try
        {
            if (sources().Locate(request.Agent, request.Session, request.Folder) is not { } found || found.Source.Read(found.File) is not { } conversation)
            {
                return null;
            }
            var from = From(request, conversation.Info.Folder);
            var prompts = conversation.Turns.Where(t => t.Who == Speaker.You).Select(StepOf).OfType<ConversationStep>();
            var others = found.Source.StepsBesideTurns(found.File).Select(s => s with { Text = Cut(s.Text) });
            var own = prompts.Concat(others).Where(s => (s.At ?? long.MaxValue) >= from).OrderBy(s => s.At ?? long.MaxValue).ToArray();
            return new StepsFound(own.TakeLast(MostSteps).ToArray(), own.Length);
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            return null;
        }
    }

    private static long From(StepsRequest request, string? began)
    {
        if (request.Since is { } since)
        {
            return since;
        }
        var copied = request.Worktree is { } worktree && began is not null && !FolderNames.Same(Path.GetFullPath(began), Path.GetFullPath(worktree));
        return copied ? request.Opened ?? long.MinValue : long.MinValue;
    }

    private static ConversationStep? StepOf(ConversationTurn turn)
    {
        if (turn.Text.StartsWith(Interrupted, StringComparison.Ordinal))
        {
            return new ConversationStep(ConversationStepKinds.Stopped, "", turn.At);
        }
        return turn.Text.StartsWith(Continued, StringComparison.Ordinal) ? null : new ConversationStep(ConversationStepKinds.Prompt, FirstLine(turn.Text), turn.At);
    }

    /// <summary>The first line with words of the user's: without the marks of pictures and pasted text. Empty for only a picture.</summary>
    private static string FirstLine(string text) =>
        Cut(PictureMark().Replace(PastedText.Unwrap(text), "").Split('\n').Select(l => l.Trim()).FirstOrDefault(l => l.Length > 0) ?? "");

    private static string Cut(string text) => text.Length > MostText ? text[..MostText] : text;

    [GeneratedRegex(@"\[Image #\d+\]")]
    private static partial Regex PictureMark();
}
