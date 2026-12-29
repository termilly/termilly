using System.Text.RegularExpressions;

namespace Termilly.Desktop.Conversations;

/// <summary>A command an agent ran, by the id its result comes under.</summary>
internal sealed record CommandRan(string Id, string Command, long? At);

/// <summary>The commits in the commands an agent ran, by the message given to <c>git commit</c>: most agents run it quietly, so its output says nothing.</summary>
internal static partial class CommitCommands
{
    /// <summary>What a line of a transcript has when a command in it may commit.</summary>
    public const string Mark = "commit";

    private const string MessageGroup = "message";
    private const int MatchTimeoutMs = 500;

    /// <summary>The commits of the commands that went through (<paramref name="worked"/>): one that failed, or was never allowed, made none.</summary>
    public static IReadOnlyList<ConversationStep> In(IEnumerable<CommandRan> commands, IReadOnlySet<string> worked) =>
        commands.Where(c => worked.Contains(c.Id))
            .SelectMany(c => Subjects(c.Command).Select(subject => new ConversationStep(ConversationStepKinds.Commit, subject, c.At)))
            .ToArray();

    /// <summary>The first line of each commit's message in a command, for bash and PowerShell.</summary>
    public static IReadOnlyList<string> Subjects(string command)
    {
        if (!command.Contains(Mark, StringComparison.Ordinal))
        {
            return [];
        }
        try
        {
            return Commit().Matches(command).Select(m => FirstLine(m.Groups[MessageGroup].Value)).Where(s => s.Length > 0).ToArray();
        }
        catch (RegexMatchTimeoutException)
        {
            return [];
        }
    }

    private static string FirstLine(string message)
    {
        var first = message.Split('\n').Select(l => l.Trim()).FirstOrDefault(l => l.Length > 0) ?? "";
        return Escaped().Replace(first, "$1").Replace("''", "'", StringComparison.Ordinal);
    }

    /// <summary>
    /// <c>git commit</c> where a command starts, up to its first message: after -m (alone or last of joined letters) or
    /// --message, in either shell's quotes, from the lines typed into cat, or as one word; or after -F -, from the lines typed into it.
    /// </summary>
    [GeneratedRegex("""
        (?:^|[;&|({\n])\s*git(?:\s+-[cC]\s+(?:"[^"\n]*"|'[^'\n]*'|\S+))*\s+commit(?=\s)(?!\s+(?:-\S+\s+)*--dry-run)
        (?:
          [^\n;|&]*?\s(?:-[a-zA-Z]*m|--message)(?:\s+|=)?
          (?: @(?<here>['"])\r?\n(?<message>.*?)\r?\n\k<here>@ | "\$\(\s*cat\s*<<[^\n]*\n(?<message>[^\n]+) | "(?<message>(?:[\\`].|[^"\\`])*)" | '(?<message>(?:''|'\\''|[^'])*)' | (?<message>[^\s"';|&]+) )
        | [^\n;|&]*?\s-F\s*-\s*<<-?\s*['"]?\w+['"]?[^\n]*\n(?<message>[^\n]+)
        )
        """, RegexOptions.IgnorePatternWhitespace | RegexOptions.Singleline | RegexOptions.CultureInvariant, MatchTimeoutMs)]
    private static partial Regex Commit();

    /// <summary>A character a shell was told to take as it is.</summary>
    [GeneratedRegex("""[\\`](["'`$\\])""")]
    private static partial Regex Escaped();
}
