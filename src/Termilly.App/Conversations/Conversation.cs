namespace Termilly.Desktop.Conversations;

/// <summary>Who said a turn of a conversation: the user, or the agent.</summary>
internal static class Speaker
{
    public const string You = "you";
    public const string Agent = "agent";
    public static readonly IReadOnlyList<string> All = [You, Agent];
}

/// <summary>One turn: what the user asked, or what the agent answered in words (tool calls and their output left out).</summary>
internal sealed record ConversationTurn(string Who, string Text, long? At);

/// <summary>
/// What search lists of a past conversation with an agent. <paramref name="Background"/>: Termilly or a program
/// started it, not the user (a review, a team member, a worker, an agent run without a terminal).
/// </summary>
internal sealed record ConversationInfo(
    string Agent, string Session, string? Title, string? Folder, string? Branch, string? Model,
    long? StartedAt, long? LastAt, bool Background, int Prompts);

/// <summary>A past conversation: what it is, and its turns.</summary>
internal sealed record Conversation(ConversationInfo Info, IReadOnlyList<ConversationTurn> Turns);

/// <summary>
/// Where an agent keeps one conversation (a file's path, or the agent's own name for it), its session and when and how
/// it was last written: it's read again only once that changes.
/// </summary>
internal sealed record ConversationFile(string Key, string Session, long Size, long Written);

/// <summary>One agent's past conversations on this computer.</summary>
internal interface IConversationSource
{
    /// <summary>The agent (AgentKinds).</summary>
    string Agent { get; }

    /// <summary>Its conversations as they are now; <paramref name="folders"/> are the folders the user works in.</summary>
    IReadOnlyList<ConversationFile> List(IReadOnlyCollection<string> folders);

    /// <summary>One of them, read; null when it has nothing to show (no prompt) or can't be read.</summary>
    Conversation? Read(ConversationFile file);
}

/// <summary>Gathers a conversation's details and turns as a source reads it, then makes it.</summary>
internal sealed class ConversationBuilder(string agent, string session)
{
    /// <summary>A turn longer than this keeps only its start: a huge paste mustn't fill the memory search lives in.</summary>
    public const int MaxTurnLength = 20_000;
    /// <summary>A title made from the first prompt keeps this much of it.</summary>
    public const int MaxTitleLength = 120;

    private readonly List<ConversationTurn> _turns = [];

    public string? Title { get; set; }
    public string? Folder { get; set; }
    public string? Branch { get; set; }
    public string? Model { get; set; }
    public long? StartedAt { get; set; }
    public long? LastAt { get; set; }
    public bool Background { get; set; }

    /// <summary>Sets the folder only once: where the conversation started.</summary>
    public void FolderOnce(string? folder) => Folder ??= string.IsNullOrWhiteSpace(folder) ? null : folder;

    /// <summary>Notes when something was written: the first time it started, the last time it was used.</summary>
    public void Saw(long? at)
    {
        if (at is not { } time)
        {
            return;
        }
        StartedAt = StartedAt is { } started ? Math.Min(started, time) : time;
        LastAt = LastAt is { } last ? Math.Max(last, time) : time;
    }

    /// <summary>Adds a turn, unless it has no words.</summary>
    public void Add(string who, string? text, long? at)
    {
        var words = text?.Trim();
        if (string.IsNullOrEmpty(words))
        {
            return;
        }
        Saw(at);
        _turns.Add(new ConversationTurn(who, words.Length > MaxTurnLength ? words[..MaxTurnLength] : words, at));
    }

    /// <summary>The conversation, or null when the user never asked anything in it.</summary>
    public Conversation? Build()
    {
        var prompts = _turns.Count(t => t.Who == Speaker.You);
        if (prompts == 0)
        {
            return null;
        }
        var title = string.IsNullOrWhiteSpace(Title) ? FirstLine(_turns.First(t => t.Who == Speaker.You).Text) : Title.Trim();
        var info = new ConversationInfo(agent, session, title, Folder, Branch, Model, StartedAt, LastAt, Background, prompts);
        return new Conversation(info, _turns.ToArray());
    }

    private static string FirstLine(string text)
    {
        var line = text.Split('\n', 2)[0].Trim();
        return line.Length > MaxTitleLength ? line[..MaxTitleLength] : line;
    }
}
