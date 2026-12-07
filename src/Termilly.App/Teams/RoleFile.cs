using System.Text;

namespace Termilly.Desktop.Teams;

/// <summary>A role as a .claude/agents file has it: what its frontmatter names, and the instructions under it.</summary>
internal sealed record RoleFile(string? Name, string? Description, string? Model, string Instructions)
{
    private const string Fence = "---";
    private const string NameKey = "name";
    private const string DescriptionKey = "description";
    private const string ModelKey = "model";
    private const char Literal = '|';
    private const char Folded = '>';
    /// <summary>What may follow a block's | or &gt;: how it's chomped and indented, which a trimmed value doesn't need.</summary>
    private const string BlockMarks = "+-123456789";

    /// <summary>
    /// Reads a file's text. Its frontmatter is read line by line, not as strict YAML: role files often have a colon in
    /// an unquoted description. Throws a <see cref="FormatException"/> saying what's wrong with a broken one.
    /// </summary>
    public static RoleFile Parse(string text)
    {
        var lines = text.TrimStart('\uFEFF').ReplaceLineEndings("\n").Split('\n');
        if (lines[0].TrimEnd() != Fence)
        {
            return new RoleFile(null, null, null, Body(lines));
        }
        var end = Array.FindIndex(lines, 1, line => line.TrimEnd() == Fence);
        if (end < 0)
        {
            throw new FormatException("its frontmatter has no closing ---");
        }
        var values = Values(lines[1..end]);
        return new RoleFile(values.GetValueOrDefault(NameKey), values.GetValueOrDefault(DescriptionKey), values.GetValueOrDefault(ModelKey), Body(lines[(end + 1)..]));
    }

    /// <summary>The file's text: every value double quoted, so quotes, colons and line breaks read back the same.</summary>
    public string Write()
    {
        var text = new StringBuilder().Append(Fence).Append('\n');
        foreach (var (key, value) in new[] { (NameKey, Name), (DescriptionKey, Description), (ModelKey, Model) })
        {
            if (!string.IsNullOrWhiteSpace(value))
            {
                text.Append(key).Append(": ").Append(Quoted(value.ReplaceLineEndings("\n"))).Append('\n');
            }
        }
        return text.Append(Fence).Append("\n\n").Append(Body(Instructions.ReplaceLineEndings("\n").Split('\n'))).Append('\n').ToString();
    }

    private static string Body(string[] lines) => string.Join('\n', lines.SkipWhile(string.IsNullOrWhiteSpace)).TrimEnd();

    private static Dictionary<string, string> Values(string[] lines)
    {
        var values = new Dictionary<string, string>(StringComparer.Ordinal);
        for (var i = 0; i < lines.Length;)
        {
            var line = lines[i++];
            var colon = line.IndexOf(':', StringComparison.Ordinal);
            // What's indented under a key belongs to it.
            var from = i;
            while (i < lines.Length && (lines[i].Length == 0 || char.IsWhiteSpace(lines[i][0])))
            {
                i++;
            }
            var key = colon > 0 ? line[..colon].TrimEnd() : "";
            if (key is NameKey or DescriptionKey or ModelKey && Value(line[(colon + 1)..].Trim(), lines[from..i]) is { Length: > 0 } value)
            {
                values[key] = value;
            }
        }
        return values;
    }

    private static string Value(string first, string[] under)
    {
        if (first.Length > 0 && first[0] is Literal or Folded && first[1..].All(BlockMarks.Contains))
        {
            return Block(under, folded: first[0] == Folded);
        }
        var whole = Fold([first, .. under.Select(l => l.Trim())]).Trim();
        return whole.Length > 0 && whole[0] is '"' or '\'' ? Unquoted(whole) : whole;
    }

    private static string Block(string[] lines, bool folded)
    {
        var indent = lines.Where(l => !string.IsNullOrWhiteSpace(l)).Select(l => l.Length - l.TrimStart().Length).DefaultIfEmpty(0).Min();
        var cut = lines.Select(l => l.Length > indent ? l[indent..] : "").ToList();
        return (folded ? Fold(cut) : string.Join('\n', cut)).Trim('\n');
    }

    /// <summary>Lines run together with spaces; an empty one is a line break.</summary>
    private static string Fold(IReadOnlyList<string> lines)
    {
        var text = new StringBuilder();
        foreach (var line in lines)
        {
            if (line.Length == 0)
            {
                text.Append('\n');
                continue;
            }
            if (text.Length > 0 && text[^1] != '\n')
            {
                text.Append(' ');
            }
            text.Append(line);
        }
        return text.ToString();
    }

    private static string Quoted(string value) =>
        "\"" + value.Replace("\\", @"\\", StringComparison.Ordinal).Replace("\"", "\\\"", StringComparison.Ordinal)
            .Replace("\n", @"\n", StringComparison.Ordinal).Replace("\t", @"\t", StringComparison.Ordinal) + "\"";

    private static string Unquoted(string value)
    {
        var quote = value[0];
        var text = new StringBuilder();
        for (var i = 1; i < value.Length; i++)
        {
            var c = value[i];
            var next = i + 1 < value.Length ? value[i + 1] : '\0';
            if (c == quote && quote == '\'' && next == quote)
            {
                text.Append(quote);
                i++;
            }
            else if (c == quote)
            {
                return text.ToString();
            }
            else if (c == '\\' && quote == '"' && next != '\0')
            {
                text.Append(next switch { 'n' => '\n', 't' => '\t', _ => next });
                i++;
            }
            else
            {
                text.Append(c);
            }
        }
        throw new FormatException("a quoted value in its frontmatter has no closing quote");
    }
}
