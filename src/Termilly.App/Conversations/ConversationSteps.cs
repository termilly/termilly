using System.Text.RegularExpressions;
using Termilly.Desktop.Features;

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

    public StepsFound? Read(StepsRequest request)
    {
        if (OwnConversation.Read(sources, request) is not { } conversation)
        {
            return null;
        }
        var prompts = conversation.Turns.Select(StepOf).OfType<ConversationStep>();
        var others = conversation.BesideTurns.Select(s => s with { Text = Cut(s.Text) });
        var own = prompts.Concat(others).OrderBy(s => s.At ?? long.MaxValue).ToArray();
        return new StepsFound(own.TakeLast(MostSteps).ToArray(), own.Length);
    }

    private static ConversationStep? StepOf(ConversationTurn turn)
    {
        if (OwnConversation.IsStop(turn))
        {
            return new ConversationStep(ConversationStepKinds.Stopped, "", turn.At);
        }
        return OwnConversation.IsPrompt(turn) ? new ConversationStep(ConversationStepKinds.Prompt, FirstLine(turn.Text), turn.At) : null;
    }

    /// <summary>The first line with words of the user's: without the marks of pictures and pasted text. Empty for only a picture.</summary>
    private static string FirstLine(string text) =>
        Cut(PictureMark().Replace(PastedText.Unwrap(text), "").Split('\n').Select(l => l.Trim()).FirstOrDefault(l => l.Length > 0) ?? "");

    private static string Cut(string text) => text.Length > MostText ? text[..MostText] : text;

    [GeneratedRegex(@"\[Image #\d+\]")]
    private static partial Regex PictureMark();
}
