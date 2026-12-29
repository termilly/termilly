using Termilly.Desktop.Features;

namespace Termilly.Desktop.Conversations;

/// <summary>
/// A closed agent in short: how many prompts it had, the first of them and when, its answer (from the turn of its last
/// commit, or its last words when it committed nothing), and its commits, oldest first.
/// </summary>
internal sealed record ConversationPreview(int Prompts, string? Prompt, long? PromptAt, string? Answer, IReadOnlyList<CommitMade> Commits);

/// <summary>What the popup beside a closed agent's row shows of its conversation.</summary>
internal interface IConversationPreviews
{
    /// <summary>Null when the conversation isn't found on this computer.</summary>
    /// <param name="repo">A folder of the repository it committed in, if that's known.</param>
    ConversationPreview? Read(StepsRequest request, string? repo);
}

/// <summary>Reads it from the agent's own files and git, only once a preview opens (<paramref name="sources"/> as in CurrentConversations).</summary>
internal sealed class ConversationPreviews(Func<IReadOnlyList<IConversationSource>> sources, ICommitLines lines) : IConversationPreviews
{
    /// <summary>The newest commits given, at most.</summary>
    public const int MostCommits = 200;

    public ConversationPreview? Read(StepsRequest request, string? repo)
    {
        if (OwnConversation.Read(sources, request) is not { } conversation)
        {
            return null;
        }
        // Neither a stop nor a summary in the middle of a turn ends it.
        var turns = conversation.Turns.Where(t => t.Who == Speaker.Agent || OwnConversation.IsPrompt(t)).ToList();
        var prompts = turns.Where(t => t.Who == Speaker.You).ToList();
        var commits = conversation.BesideTurns.Where(s => s.Kind == ConversationStepKinds.Commit).TakeLast(MostCommits).ToList();
        return new ConversationPreview(prompts.Count, prompts.Count > 0 ? PastedText.Unwrap(prompts[0].Text) : null, prompts.FirstOrDefault()?.At,
            AnswerOf(turns, commits.LastOrDefault()?.At), lines.Of(repo, commits));
    }

    private static string? AnswerOf(List<ConversationTurn> turns, long? committed)
    {
        var last = turns.LastOrDefault(t => t.Who == Speaker.Agent)?.Text;
        if (committed is not { } at)
        {
            return last;
        }
        var asked = turns.FindLastIndex(t => t.Who == Speaker.You && t.At <= at);
        return turns.Skip(asked + 1).TakeWhile(t => t.Who == Speaker.Agent).LastOrDefault()?.Text ?? last;
    }
}
