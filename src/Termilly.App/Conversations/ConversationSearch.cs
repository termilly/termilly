using System.IO;

namespace Termilly.Desktop.Conversations;

/// <summary>
/// What the user searches past conversations for (js/conversations.js). <paramref name="Text"/>: words that must all be
/// there. <paramref name="Who"/>: only in the user's prompts (Speaker.You) or the agent's replies (Speaker.Agent).
/// <paramref name="In"/>, <paramref name="Branch"/>: part of the folder or branch. <paramref name="SinceDays"/>: used in
/// the last so many days. <paramref name="Background"/>: Termilly's and programs' own sessions too.
/// <paramref name="Here"/>: the folder the user is in, whose conversations come first.
/// </summary>
internal sealed record ConversationQuery(
    string Text = "", string? Agent = null, string? In = null, string? Branch = null, int? SinceDays = null,
    string? Who = null, bool Background = false, string? Here = null, int Limit = ConversationQuery.DefaultLimit)
{
    public const int DefaultLimit = 50;
    public const int MostLimit = 500;
    /// <summary>since: beyond this is all of it (and a number of days far larger would overflow a time span).</summary>
    public const int MostDays = 100 * 366;
}

/// <summary>A turn with the searched words, cut to the part around the first of them.</summary>
internal sealed record ConversationSnippet(string Who, string Text, int Turn);

/// <summary>A conversation search found, with where.</summary>
internal sealed record ConversationHit(ConversationInfo Info, IReadOnlyList<ConversationSnippet> Snippets, int Matches);

/// <summary>What a search found: the best ones, and how many there were in all.</summary>
internal sealed record ConversationResults(IReadOnlyList<ConversationHit> Hits, int Total);

/// <summary>One conversation: which agent's, and its session.</summary>
internal sealed record ConversationKey(string Agent = "", string Session = "");

/// <summary>
/// A closed agent's conversation (js/closedchats.js): its last prompt on one line, how many turns it has, whether it has
/// every searched word (<paramref name="Found"/>) and the turns with them.
/// </summary>
internal sealed record ClosedConversation(
    ConversationInfo Info, string LastPrompt, int Turns, bool Found, IReadOnlyList<ConversationSnippet> Snippets);

/// <summary>Searches conversations: every word must be there; a title beats a prompt, which beats a reply.</summary>
internal static class ConversationSearch
{
    /// <summary>A hit shows at most this many of its turns.</summary>
    public const int MostSnippets = 3;
    /// <summary>Text kept around a match in a snippet, on each side.</summary>
    public const int Around = 80;
    public const string Cut = "…";

    /// <summary>Where the words were found, best first.</summary>
    private enum Place
    {
        Title,
        Prompt,
        Reply,
    }

    public static ConversationResults Search(IEnumerable<Conversation> all, ConversationQuery query, long now)
    {
        var words = query.Text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        var found = new List<(ConversationHit Hit, Place Place)>();
        foreach (var c in all.Where(c => Passes(c.Info, query, now)))
        {
            if (words.Length == 0)
            {
                found.Add((new ConversationHit(c.Info, [], 0), Place.Title));
            }
            else if (Match(c, words, query.Who) is { } hit)
            {
                found.Add(hit);
            }
        }
        var limit = Math.Clamp(query.Limit, 1, ConversationQuery.MostLimit);
        var ranked = found
            .OrderBy(f => f.Place)
            .ThenByDescending(f => IsHere(f.Hit.Info, query.Here))
            .ThenByDescending(f => f.Hit.Info.LastAt ?? 0)
            .Select(f => f.Hit)
            .Take(limit)
            .ToArray();
        return new ConversationResults(ranked, found.Count);
    }

    /// <summary>The conversations of closed terminals, all that are known, each with whether and where it has the words.</summary>
    public static IReadOnlyList<ClosedConversation> Closed(IEnumerable<Conversation> all, IReadOnlyList<ConversationKey> keys, string text)
    {
        var asked = keys.ToHashSet();
        var words = text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        return all.Where(c => asked.Contains(new ConversationKey(c.Info.Agent, c.Info.Session)))
            .Select(c => Closed(c, words.Length > 0 ? Match(c, words, who: null)?.Item1 : null))
            .ToArray();
    }

    private static ClosedConversation Closed(Conversation c, ConversationHit? hit)
    {
        var last = c.Turns.LastOrDefault(t => t.Who == Speaker.You)?.Text ?? "";
        return new ClosedConversation(c.Info, Excerpt(last, []), c.Turns.Count, hit is not null, hit?.Snippets ?? []);
    }

    private static bool Passes(ConversationInfo info, ConversationQuery q, long now) =>
        (q.Background || !info.Background)
        && (string.IsNullOrEmpty(q.Agent) || string.Equals(info.Agent, q.Agent, StringComparison.OrdinalIgnoreCase))
        && Has(info.Folder, q.In)
        && Has(info.Branch, q.Branch)
        && (q.SinceDays is not { } days || days >= ConversationQuery.MostDays
            || (info.LastAt ?? 0) >= now - TimeSpan.FromDays(Math.Max(0, days)).Ticks / TimeSpan.TicksPerMillisecond);

    private static bool Has(string? value, string? part) =>
        string.IsNullOrEmpty(part) || (value?.Replace('\\', '/').Contains(part.Replace('\\', '/'), StringComparison.OrdinalIgnoreCase) ?? false);

    private static bool IsHere(ConversationInfo info, string? here) => FolderNames.Same(info.Folder, here);

    /// <summary>The conversation when it has every word, with its best place and the turns that have the first.</summary>
    private static (ConversationHit, Place)? Match(Conversation c, string[] words, string? who)
    {
        var turns = c.Turns.Select((t, i) => (Turn: t, Index: i)).Where(t => who is null || t.Turn.Who == who).ToArray();
        var titleCounts = who is null; // a title is the agent's summary: neither the user's words nor a reply
        bool InTitle(string w) => titleCounts && (c.Info.Title?.Contains(w, StringComparison.OrdinalIgnoreCase) ?? false);
        if (!words.All(w => InTitle(w) || turns.Any(t => t.Turn.Text.Contains(w, StringComparison.OrdinalIgnoreCase))))
        {
            return null;
        }
        var matching = turns.Where(t => words.Any(w => t.Turn.Text.Contains(w, StringComparison.OrdinalIgnoreCase))).ToArray();
        var place = words.All(InTitle) ? Place.Title
            : matching.Any(t => t.Turn.Who == Speaker.You) ? Place.Prompt
            : Place.Reply;
        var snippets = matching
            .OrderBy(t => t.Turn.Who == Speaker.You ? 0 : 1)
            .Take(MostSnippets)
            .OrderBy(t => t.Index)
            .Select(t => new ConversationSnippet(t.Turn.Who, Excerpt(t.Turn.Text, words), t.Index))
            .ToArray();
        return (new ConversationHit(c.Info, snippets, matching.Length), place);
    }

    /// <summary>The text around the first word found in it, on one line.</summary>
    internal static string Excerpt(string text, IReadOnlyList<string> words)
    {
        var at = words.Select(w => text.IndexOf(w, StringComparison.OrdinalIgnoreCase)).Where(i => i >= 0).DefaultIfEmpty(0).Min();
        var start = Math.Max(0, at - Around);
        var end = Math.Min(text.Length, at + Around * 2);
        var part = string.Join(' ', text[start..end].Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        return (start > 0 ? Cut : "") + part + (end < text.Length ? Cut : "");
    }
}
