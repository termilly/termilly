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
    /// <summary>What the agent said last to a prompt (ReadTalk alone gives it).</summary>
    public const string Reply = "reply";
    public static readonly IReadOnlyList<string> All = [Prompt, Commit, Stopped, Reply];
}

/// <summary>One step: a prompt's first line, a commit's, a stop (no words), or a reply.</summary>
internal sealed record ConversationStep(string Kind, string Text, long? At);

/// <summary>The newest steps of a conversation, oldest first, and how many it has in all, the replies left out.</summary>
internal sealed record StepsFound(IReadOnlyList<ConversationStep> Steps, int Total);

/// <summary>What was asked of a past agent and what it committed, oldest first.</summary>
internal interface IConversationSteps
{
    /// <summary>The newest steps; null when the conversation isn't found on this computer.</summary>
    StepsFound? Read(StepsRequest request);

    /// <summary>The same with whole prompts, each with the agent's last words to it: for an agent opened in the Agentic view.</summary>
    StepsFound? ReadTalk(StepsRequest request);
}

/// <summary>Reads the steps from the agent's own files, for one conversation at a time (<paramref name="sources"/> as in CurrentConversations).</summary>
internal sealed partial class ConversationSteps(Func<IReadOnlyList<IConversationSource>> sources) : IConversationSteps
{
    /// <summary>The newest steps given, at most.</summary>
    public const int MostSteps = 200;
    /// <summary>A step's text is cut to this: a row shows its start, its tooltip all of this.</summary>
    public const int MostText = 200;

    /// <summary>With whole texts, the newest steps given and the length each is cut to.</summary>
    public const int MostTalkSteps = 60;
    public const int MostTalkText = 2000;

    public StepsFound? Read(StepsRequest request) => Found(request, turns => turns.Select(StepOf).OfType<ConversationStep>(), MostSteps);

    public StepsFound? ReadTalk(StepsRequest request) => Found(request, TalkOf, MostTalkSteps);

    private StepsFound? Found(StepsRequest request, Func<IReadOnlyList<ConversationTurn>, IEnumerable<ConversationStep>> said, int most)
    {
        if (OwnConversation.Read(sources, request) is not { } conversation)
        {
            return null;
        }
        var others = conversation.BesideTurns.Select(s => s with { Text = Cut(s.Text) });
        var own = said(conversation.Turns).Concat(others).OrderBy(s => s.At ?? long.MaxValue).ToArray();
        return new StepsFound(own.TakeLast(most).ToArray(), own.Count(s => s.Kind != ConversationStepKinds.Reply));
    }

    /// <summary>Prompts, stops and the agent's last words before the next of them. A summary it goes on from ends nothing.</summary>
    private static IEnumerable<ConversationStep> TalkOf(IReadOnlyList<ConversationTurn> turns)
    {
        ConversationTurn? said = null;
        foreach (var turn in turns)
        {
            if (turn.Who == Speaker.Agent)
            {
                said = turn;
            }
            else if (StepOf(turn) is { } step)
            {
                if (said is not null)
                {
                    yield return ReplyOf(said);
                }
                said = null;
                yield return step.Kind == ConversationStepKinds.Prompt ? step with { Text = Whole(turn.Text) } : step;
            }
        }
        if (said is not null)
        {
            yield return ReplyOf(said);
        }
    }

    private static ConversationStep ReplyOf(ConversationTurn turn) => new(ConversationStepKinds.Reply, Cut(turn.Text.Trim(), MostTalkText), turn.At);

    private static string Whole(string text) => Cut(PictureMark().Replace(PastedText.Unwrap(text), "").Trim(), MostTalkText);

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

    private static string Cut(string text, int most = MostText) => text.Length > most ? text[..most] : text;

    [GeneratedRegex(@"\[Image #\d+\]")]
    private static partial Regex PictureMark();
}
