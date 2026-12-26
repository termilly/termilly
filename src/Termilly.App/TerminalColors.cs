using System.Text.RegularExpressions;

namespace Termilly.Desktop;

/// <summary>
/// A terminal's text and background colour, for a program that asks which they are (OSC 10 ; ? and OSC 11 ; ?) before
/// the page can say. Null for one in a form not read here: the page answers for it.
/// </summary>
internal sealed partial record TerminalColors(string? Foreground, string? Background)
{
    private const string ForegroundCode = "10";

    /// <summary>The colours as the page saved them (#rrggbb, or #rrggbbaa for a see-through background).</summary>
    public static TerminalColors Of(string? foreground, string? background) => new(Spec(foreground), Spec(background));

    /// <summary>Adds the answer to each colour asked for in <paramref name="output"/>, and gives the output without those questions.</summary>
    public string Answer(string output, List<string> replies) => Asked().Replace(output, asked =>
    {
        var code = asked.Groups[1].Value;
        if ((code == ForegroundCode ? Foreground : Background) is not { } color)
        {
            return asked.Value;
        }
        replies.Add($"\u001b]{code};{color}\u001b\\");
        return "";
    });

    /// <summary>The start of a question at the end of <paramref name="output"/>, the rest of which is still to come; or none.</summary>
    public static string UnfinishedIn(string output) => Unfinished().Match(output).Value;

    /// <summary>A colour as xterm answers it: rgb:cece/c0c0/9d9d, each part's two digits twice.</summary>
    private static string? Spec(string? color)
    {
        if (color is null || Hex().Match(color) is not { Success: true } hex)
        {
            return null;
        }
        return $"rgb:{Twice("r")}/{Twice("g")}/{Twice("b")}";

        string Twice(string part)
        {
            var digits = hex.Groups[part].Value.ToLowerInvariant();
            return digits + digits;
        }
    }

    [GeneratedRegex(@"\e\](1[01]);\?(?:\a|\e\\)")]
    private static partial Regex Asked();

    [GeneratedRegex(@"\e(?:\](?:1(?:[01](?:;(?:\?\e?)?)?)?)?)?\z")]
    private static partial Regex Unfinished();

    [GeneratedRegex(@"^#(?<r>[0-9a-fA-F]{2})(?<g>[0-9a-fA-F]{2})(?<b>[0-9a-fA-F]{2})(?:[0-9a-fA-F]{2})?$")]
    private static partial Regex Hex();
}
