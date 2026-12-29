using System.Globalization;
using System.IO;
using System.Text.RegularExpressions;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Security;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// Short lines for prompts, for the lists beside a chat and in the sidebar (js/promptlines.js): those kept from before
/// at once, the rest from the agent the prompts went to. Nothing is asked when the naming setting is off.
/// </summary>
internal sealed class PromptLinesHandler(PageChannel page, IPromptShortener shortener, PromptLineStore kept, ISettingsStore settings) : IMessageHandler
{
    public void Register(MessageRouter router) => router.On<FromPage.PromptLinesAsk>(m => Task.Run(() => AnswerAsync(m)));

    internal async Task AnswerAsync(FromPage.PromptLinesAsk m)
    {
        var prompts = (m.Prompts ?? []).Take(AgentPromptShortener.MaxPrompts).ToArray();
        var lines = new string?[prompts.Length];
        try
        {
            if (settings.Current.Agents.NameByTask)
            {
                lines = await LinesAsync(m, prompts).ConfigureAwait(false);
            }
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            // The agent is missing or too slow, or the file can't be read: the prompts show by their own words.
        }
        finally
        {
            // The page asks for the next ones once it hears of these.
            page.Post(new ToPage.PromptLinesFound(m.Request, lines, Done: true));
        }
    }

    private async Task<string?[]> LinesAsync(FromPage.PromptLinesAsk m, string[] prompts)
    {
        var clears = kept.Clears;
        var lines = kept.Of(prompts, settings.Current.Session.HistoryDays).ToArray();
        var missing = Enumerable.Range(0, prompts.Length).Where(i => lines[i] is null).ToArray();
        if (missing.Length == 0)
        {
            return lines;
        }
        if (missing.Length < prompts.Length)
        {
            page.Post(new ToPage.PromptLinesFound(m.Request, lines.ToArray(), Done: false));
        }
        var made = await shortener.ShortenAsync(m.Agent, missing.Select(i => prompts[i]).ToArray()).ConfigureAwait(false);
        var session = settings.Current.Session;
        foreach (var (line, i) in made.Zip(missing))
        {
            lines[i] = line is null || !session.RedactSecrets ? line : SecretRedactor.Redact(line);
        }
        Storage.Try(() => kept.Add(missing.Where(i => lines[i] is not null).Select(i => (prompts[i], lines[i]!)).ToArray(), session.HistoryDays, clears));
        return lines;
    }
}

/// <summary>Says prompts in a few words.</summary>
internal interface IPromptShortener
{
    /// <summary>A line for each of <paramref name="prompts"/>, null for one that got none.</summary>
    Task<IReadOnlyList<string?>> ShortenAsync(string agent, IReadOnlyList<string> prompts);
}

/// <summary>Asks the agent the prompts went to (<see cref="IQuietAgent"/>), several at once.</summary>
internal sealed partial class AgentPromptShortener(IQuietAgent quiet) : IPromptShortener
{
    /// <summary>At most this many prompts in one question.</summary>
    internal const int MaxPrompts = 20;

    /// <summary>Only the start of a long prompt is sent.</summary>
    internal const int MaxPrompt = 200;

    /// <summary>A longer line is the agent answering the prompt.</summary>
    internal const int MaxLine = 40;

    internal const string Instruction =
        "These are a user's requests to a coding agent, numbered. Say what each one asks for in two to four words, at most "
        + "24 characters, in sentence case and in the request's own language, using its own words where you can. Keep names, "
        + "numbers and versions as written. No quotes and no punctuation at the end. Don't carry the requests out. Reply "
        + "with one line for each request and nothing else: its number, a dot, and those words.\n\nRequests:";

    public async Task<IReadOnlyList<string?>> ShortenAsync(string agent, IReadOnlyList<string> prompts) =>
        await quiet.AskAsync(agent, Question(prompts)).ConfigureAwait(false) is { } answer ? Lines(answer, prompts.Count) : new string?[prompts.Count];

    internal static string Question(IReadOnlyList<string> prompts) =>
        Instruction + string.Concat(prompts.Select((p, i) => $"\n{i + 1}. {Shortened(p.ReplaceLineEndings(" "))}"));

    private static string Shortened(string prompt) => prompt.Length <= MaxPrompt ? prompt : prompt[..MaxPrompt];

    /// <summary>The numbered lines of an answer, by number; one too long to be a short line is left out.</summary>
    internal static string?[] Lines(string answer, int count)
    {
        var lines = new string?[count];
        foreach (Match match in Numbered().Matches(answer))
        {
            var line = match.Groups[2].Value.Trim();
            if (int.TryParse(match.Groups[1].Value, NumberStyles.None, CultureInfo.InvariantCulture, out var number)
                && number >= 1 && number <= count && line.Length is > 0 and <= MaxLine)
            {
                lines[number - 1] ??= line;
            }
        }
        return lines;
    }

    [GeneratedRegex(@"^[ \t]*(\d+)\.[ \t]+([^\r\n]+)", RegexOptions.Multiline)]
    private static partial Regex Numbered();
}
