using System.Text.RegularExpressions;

namespace Termilly.Desktop.Features;

/// <summary>Looks for Claude Code's prompt box (<see cref="ClaudePromptBox"/>) in output that comes in parts.</summary>
internal sealed partial class PromptBoxWatch
{
    /// <summary>The end of the output so far, kept with the next part.</summary>
    private string _tail = "";

    /// <summary>Whether the box is drawn in <paramref name="data"/>, or across its start and what came before.</summary>
    public bool Sees(string data)
    {
        var seen = _tail + data;
        _tail = seen[^Math.Min(ClaudePromptBox.KeptLength, seen.Length)..];
        return Drawn().IsMatch(seen);
    }

    [GeneratedRegex(ClaudePromptBox.Drawn)]
    private static partial Regex Drawn();
}
