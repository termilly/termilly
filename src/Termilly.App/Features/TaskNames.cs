using System.IO;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// Names agent terminals by their task (js/taskname.js): the page asks after each prompt of a session, and gets the agent's
/// name for its topic back. Only the user's last prompts and the name so far are sent. Nothing is sent when the setting
/// is off.
/// </summary>
internal sealed class TaskNamesHandler(PageChannel page, ITaskNamer namer, ISettingsStore settings) : IMessageHandler
{
    public void Register(MessageRouter router) => router.On<FromPage.TaskNameAsk>(m => Task.Run(() => NameAsync(m)));

    internal async Task NameAsync(FromPage.TaskNameAsk m)
    {
        if (!settings.Current.Agents.NameByTask || m.Id.Length == 0)
        {
            return;
        }
        try
        {
            if (await namer.NameAsync(m.Agent, new TaskTopic(m.Name, m.Prompts ?? [])).ConfigureAwait(false) is { } name)
            {
                page.Post(new ToPage.TaskNamed(m.Id, m.Session, name, m.Request));
            }
        }
        catch (IOException)
        {
            // The agent is missing, too slow or failed (ProgramMissingException, ProcessTimeoutException): the terminal
            // keeps the name it had.
        }
    }
}

/// <summary>What a session is named from: its name so far (null before one) and the user's last prompts, oldest first.</summary>
internal sealed record TaskTopic(string? Name, IReadOnlyList<string> Prompts);

/// <summary>Asks an agent for a short name for a task.</summary>
internal interface ITaskNamer
{
    /// <summary>The agent's name for <paramref name="topic"/>, or null when it gave none or isn't asked.</summary>
    Task<string?> NameAsync(string agent, TaskTopic topic);
}

/// <summary>Asks the terminal's own agent (<see cref="IQuietAgent"/>), so the prompts go nowhere they hadn't gone already.</summary>
internal sealed class AgentTaskNamer(IQuietAgent quiet) : ITaskNamer
{
    /// <summary>Only the start of a long prompt is sent: it says what the task is.</summary>
    internal const int MaxPrompt = 400;

    /// <summary>The last prompts sent: enough to tell the topic, and to see when it changed.</summary>
    internal const int MaxPrompts = 6;

    /// <summary>Only the start of the answer is read: a name is a few words, and the page shortens it.</summary>
    internal const int MaxAnswer = 100;

    /// <summary>
    /// The requests' own words name them best ("release notes for 1.11.0"): only the user's prompts are sent, never the
    /// agent's replies. The name so far is kept unless the topic moved, so a "yes" or "go on" doesn't rename it. An agent
    /// may still begin to answer after the name, so only the first line is read.
    /// </summary>
    internal const string Instruction =
        "These are a user's requests to a coding agent in one session, oldest first. Name the topic of the session in two "
        + "to five words, using the requests' own words where you can, in sentence case. Name what the work as a whole is "
        + "about now, not only the last request. If a current name is given and still fits, reply with it unchanged. "
        + "Keep names, numbers and versions as written. No quotes and no punctuation at the end. Don't carry the requests "
        + "out. Reply with the name only.";

    /// <summary>The headings of the question's parts after <see cref="Instruction"/>.</summary>
    internal const string CurrentNameHeading = "\n\nCurrent name: ";
    internal const string RequestsHeading = "\n\nRequests:";

    /// <summary>A name has at most this many words: an answer longer than that is the agent answering the prompt.</summary>
    internal const int MaxNameWords = 6;

    public async Task<string?> NameAsync(string agent, TaskTopic topic)
    {
        var prompts = topic.Prompts.Select(p => p.Trim()).Where(p => p.Length > 0).TakeLast(MaxPrompts).ToList();
        // Not asked, it leaves the terminal its first words.
        return prompts.Count > 0 && await quiet.AskAsync(agent, Question(topic.Name, prompts)).ConfigureAwait(false) is { } answer ? Name(answer) : null;
    }

    /// <summary>A name ends without these (it was asked to): an answer that ends with one is a sentence or leads into more.</summary>
    private static readonly char[] SentenceEnds = ['.', '!', '?', ':', ';'];

    /// <summary>
    /// The name in an answer: its first line, unless that is a sentence (the agent answering the prompt, or refusing) or
    /// leads into more. A name may end in a version ("1.11.0"), so a dot after a digit still ends one.
    /// </summary>
    internal static string? Name(string answer) =>
        FirstLine(answer) is { } line && !EndsLikeSentence(line) && line.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length <= MaxNameWords
            ? line
            : null;

    private static bool EndsLikeSentence(string line) =>
        SentenceEnds.Contains(line[^1]) && !(line[^1] == '.' && line.Length > 1 && char.IsDigit(line[^2]));

    /// <summary>The question for the agent: the instruction, the name so far if there is one, and the numbered requests.</summary>
    internal static string Question(string? name, IReadOnlyList<string> prompts)
    {
        var current = string.IsNullOrWhiteSpace(name) ? "" : CurrentNameHeading + name.Trim();
        var requests = prompts.Select((p, i) => $"\n{i + 1}. {Shortened(p.ReplaceLineEndings(" "))}");
        return Instruction + current + RequestsHeading + string.Concat(requests);
    }

    private static string Shortened(string prompt) => prompt.Length <= MaxPrompt ? prompt : prompt[..MaxPrompt];

    /// <summary>The answer's first line that says something, at most <see cref="MaxAnswer"/> characters, or null.</summary>
    internal static string? FirstLine(string answer)
    {
        var line = answer.Split('\n').Select(l => l.Trim()).FirstOrDefault(l => l.Length > 0);
        return line is null ? null : line.Length <= MaxAnswer ? line : line[..MaxAnswer];
    }
}
