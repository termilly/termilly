using System.IO;
using System.Text;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Conversations;

/// <summary>An agent's conversation as it is now, for one that is handed to another agent.</summary>
internal interface ICurrentConversations
{
    /// <summary>The conversation; null when it isn't found, or nothing was asked in it yet.</summary>
    /// <param name="folder">Where the agent works: OpenCode lists its sessions by folder.</param>
    Conversation? Read(string agent, string session, string? folder);
}

/// <summary>
/// Reads the one conversation from the agent's own files, past the search's index: that one may be minutes behind, and
/// reads every transcript there is. <paramref name="sources"/> gives fresh ones, as OpenCode's keeps its list for a while.
/// </summary>
internal sealed class CurrentConversations(Func<IReadOnlyList<IConversationSource>> sources) : ICurrentConversations
{
    public Conversation? Read(string agent, string session, string? folder)
    {
        try
        {
            return sources().Locate(agent, session, folder) is { } found ? found.Source.Read(found.File) : null;
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            return null;
        }
    }
}

/// <summary>Where one conversation is: its agent's source, and its place there.</summary>
internal sealed record LocatedConversation(IConversationSource Source, ConversationFile File);

internal static class ConversationPlaces
{
    /// <summary>Finds one conversation; null when its agent doesn't list it.</summary>
    /// <param name="folder">Where the agent worked: OpenCode lists its sessions by folder.</param>
    public static LocatedConversation? Locate(this IReadOnlyList<IConversationSource> sources, string agent, string session, string? folder)
    {
        var source = sources.FirstOrDefault(s => s.Agent == agent);
        var file = source?.List(folder is null ? [] : [folder])?.Files.FirstOrDefault(f => f.Session == session);
        return file is null ? null : new LocatedConversation(source!, file);
    }
}

/// <summary>A conversation as text in parts, the newest first, so an agent reads back only as far as it needs.</summary>
internal static class ConversationText
{
    /// <summary>A part's length: what an agent's tool can return at once.</summary>
    public const int PartLength = 20_000;

    private const string YouSaid = "User:";
    private const string AgentSaid = "Agent:";

    /// <summary>Its first <paramref name="turns"/> turns (0: all) in parts of whole turns, each in the order it was said.</summary>
    public static IReadOnlyList<string> Parts(IReadOnlyList<ConversationTurn> all, int turns)
    {
        var parts = new List<string>();
        var part = new StringBuilder();
        foreach (var turn in all.Take(turns > 0 ? turns : all.Count).Reverse())
        {
            var said = $"{(turn.Who == Speaker.You ? YouSaid : AgentSaid)}\n{turn.Text}\n\n";
            if (part.Length > 0 && part.Length + said.Length > PartLength)
            {
                parts.Add(part.ToString().TrimEnd());
                part.Clear();
            }
            part.Insert(0, said);
        }
        if (part.Length > 0)
        {
            parts.Add(part.ToString().TrimEnd());
        }
        return parts;
    }

    /// <summary>The turns from the <paramref name="prompts"/>th last prompt on; all of them when it has fewer.</summary>
    public static IReadOnlyList<ConversationTurn> Recent(IReadOnlyList<ConversationTurn> all, int prompts)
    {
        var from = all.Count;
        for (var left = prompts; left > 0 && from > 0;)
        {
            from--;
            if (all[from].Who == Speaker.You)
            {
                left--;
            }
        }
        return all.Skip(from).ToArray();
    }
}
