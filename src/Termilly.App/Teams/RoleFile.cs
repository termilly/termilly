using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace Termilly.Desktop.Teams;

/// <summary>A role as a .claude/agents file has it: what its frontmatter names, and the instructions under it.</summary>
internal sealed partial record RoleFile(string? Name, string? Description, string? Model, string Instructions)
{
    private const string Fence = "---";
    private const string NameKey = "name";
    private const string DescriptionKey = "description";
    private const string ModelKey = "model";
    /// <summary>The hex digits after an x or u escape.</summary>
    private const int ByteDigits = 2;
    private const int CharDigits = 4;
    private const char Comment = '#';
    private const char Literal = '|';
    private const char Folded = '>';

    /// <summary>
    /// Reads a file's text. Its frontmatter is read line by line, not as strict YAML: role files often have a colon in
    /// an unquoted description. Throws a <see cref="FormatException"/> saying what's wrong with a broken one.
    /// </summary>
    public static RoleFile Parse(string text)
    {
        var content = text.StartsWith('\uFEFF') ? text[1..] : text;
        var lines = Lines(content);
        if (lines[0].TrimEnd() != Fence)
        {
            return new RoleFile(null, null, null, content);
        }
        var end = Array.FindIndex(lines, 1, line => line.TrimEnd() == Fence);
        if (end < 0)
        {
            throw new FormatException("its frontmatter has no closing ---");
        }
        var values = Values(lines[1..end]);
        return new RoleFile(values.GetValueOrDefault(NameKey), values.GetValueOrDefault(DescriptionKey), values.GetValueOrDefault(ModelKey), Body(content, afterLines: end + 1));
    }

    /// <summary>The file's text: every value double quoted, so quotes, colons and line breaks read back the same.</summary>
    public string Write()
    {
        var text = new StringBuilder().Append(Fence).Append('\n');
        foreach (var (key, value) in new[] { (NameKey, Name), (DescriptionKey, Description), (ModelKey, Model) })
        {
            if (!string.IsNullOrEmpty(value))
            {
                text.Append(key).Append(": ").Append(Quoted(value)).Append('\n');
            }
        }
        // After a final CR a lone LF would read as one CRLF, and take the CR with it.
        var last = Instructions.EndsWith('\r') ? "\r\n" : "\n";
        return text.Append(Fence).Append("\n\n").Append(Instructions).Append(last).ToString();
    }

    private static string[] Lines(string text) => text.Replace("\r\n", "\n", StringComparison.Ordinal).Split('\n');

    /// <summary>
    /// The instructions under a frontmatter, their line endings as they are: without the one empty line that sets them
    /// off, and the line break <see cref="Write"/> ends the file with.
    /// </summary>
    private static string Body(string content, int afterLines)
    {
        var from = 0;
        for (var line = 0; line < afterLines; line++)
        {
            var end = content.IndexOf('\n', from);
            from = end < 0 ? content.Length : end + 1;
        }
        var body = content[from..];
        var blank = body.StartsWith('\n') ? 1 : body.StartsWith("\r\n", StringComparison.Ordinal) ? 2 : 0;
        body = body[blank..];
        var last = body.EndsWith("\r\n", StringComparison.Ordinal) ? 2 : body.EndsWith('\n') ? 1 : 0;
        return body[..^last];
    }

    private static Dictionary<string, string> Values(string[] lines)
    {
        var values = new Dictionary<string, string>(StringComparer.Ordinal);
        for (var i = 0; i < lines.Length;)
        {
            var line = lines[i++];
            if (string.IsNullOrWhiteSpace(line) || line[0] == Comment)
            {
                continue;
            }
            var colon = KeyEnd(line);
            // What's indented under a key belongs to it.
            var from = i;
            while (i < lines.Length && (lines[i].Length == 0 || char.IsWhiteSpace(lines[i][0]) || IsListItem(lines[i])))
            {
                i++;
            }
            var key = line[..colon].TrimEnd();
            var first = line[(colon + 1)..].Trim();
            var ours = key is NameKey or DescriptionKey or ModelKey;
            // Another key's value is read too, so a broken one is refused; what's only nested under it isn't a value.
            if ((ours || WithoutComment(first).Length > 0 || OpensList(lines[from..i])) && Value(first, lines[from..i]) is { Length: > 0 } value && ours)
            {
                values[key] = value;
            }
        }
        return values;
    }

    private static bool IsListItem(string line) => line == "-" || line.StartsWith("- ", StringComparison.Ordinal);

    private static bool OpensList(string[] under) => under.Select(l => l.Trim()).FirstOrDefault(l => l.Length > 0 && l[0] != Comment) is ['[' or '{', ..];

    /// <summary>Where a line's key ends: at a colon with a space or nothing after it.</summary>
    private static int KeyEnd(string line)
    {
        for (var i = 1; i < line.Length && !char.IsWhiteSpace(line[0]); i++)
        {
            if (line[i] == ':' && (i + 1 == line.Length || char.IsWhiteSpace(line[i + 1])))
            {
                return i;
            }
        }
        throw new FormatException($"its frontmatter has a line that isn't \"key: value\": {line.Trim()}");
    }

    private static string WithoutComment(string line)
    {
        var at = line.Length > 0 && line[0] == Comment ? 0 : line.IndexOf($" {Comment}", StringComparison.Ordinal);
        return at < 0 ? line : line[..at].TrimEnd();
    }

    private static string Value(string first, string[] under)
    {
        var head = WithoutComment(first);
        if (head is [Literal or Folded, .. var marks])
        {
            return BlockMarks().IsMatch(marks)
                ? Block(under, folded: head[0] == Folded)
                : throw new FormatException($"its frontmatter has text after {head[0]}");
        }
        string[] lines = [first, .. under.Select(l => l.Trim())];
        var start = lines.FirstOrDefault(l => l.Length > 0 && l[0] != Comment);
        if (start is ['"' or '\'', ..])
        {
            return Unquoted(Fold(lines).Trim());
        }
        if (start is ['[' or '{', ..])
        {
            CheckFlow(string.Join('\n', lines.SkipWhile(l => l != start)));
        }
        return Fold([.. lines.Where(l => l.Length == 0 || l[0] != Comment).Select(WithoutComment)]).Trim();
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

    /// <summary>
    /// What may follow a block's | or &gt;: one chomping mark and one indentation digit, in either order. A trimmed
    /// value needs neither.
    /// </summary>
    [GeneratedRegex(@"^([+-][1-9]?|[1-9][+-]?)?\z", RegexOptions.CultureInvariant)]
    private static partial Regex BlockMarks();

    private static string Quoted(string value) =>
        "\"" + value.Replace("\\", @"\\", StringComparison.Ordinal).Replace("\"", "\\\"", StringComparison.Ordinal)
            .Replace("\n", @"\n", StringComparison.Ordinal).Replace("\t", @"\t", StringComparison.Ordinal)
            .Replace("\r", @"\r", StringComparison.Ordinal) + "\"";

    /// <summary>Refuses a [list] or {map} that isn't closed, or has more after it than a comment.</summary>
    private static void CheckFlow(string value)
    {
        var open = new Stack<char>();
        var quote = '\0';
        for (var i = 0; i < value.Length; i++)
        {
            var c = value[i];
            if (quote != '\0')
            {
                i += c == '\\' && quote == '"' ? 1 : 0;
                quote = c == quote ? '\0' : quote;
            }
            else if (c is '"' or '\'' && (char.IsWhiteSpace(value[i - 1]) || value[i - 1] is '[' or '{' or ',' or ':'))
            {
                quote = c;
            }
            else if (c == Comment && char.IsWhiteSpace(value[i - 1]))
            {
                var end = value.IndexOf('\n', i);
                i = end < 0 ? value.Length : end;
            }
            else if (c is '[' or '{')
            {
                open.Push(c == '[' ? ']' : '}');
            }
            else if (c is ']' or '}')
            {
                if (open.Pop() != c || (open.Count == 0 && value[(i + 1)..].Split('\n').Any(l => WithoutComment(l.Trim()).Length > 0)))
                {
                    break;
                }
                if (open.Count == 0)
                {
                    return;
                }
            }
        }
        throw new FormatException("a list in its frontmatter isn't closed properly");
    }

    /// <summary>Adds what a double quoted escape stands for; how many characters followed its backslash.</summary>
    private static int Escape(ReadOnlySpan<char> after, StringBuilder text)
    {
        var digits = after[0] switch { 'x' => ByteDigits, 'u' => CharDigits, _ => 0 };
        if (digits > 0 && after.Length > digits && ushort.TryParse(after.Slice(1, digits), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out var code))
        {
            text.Append((char)code);
            return digits + 1;
        }
        text.Append(after[0] switch
        {
            'n' => '\n',
            't' => '\t',
            'r' => '\r',
            '\\' or '"' or '/' => after[0],
            _ => throw new FormatException($"its frontmatter has an unknown escape, \\{after[0]}"),
        });
        return 1;
    }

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
                var after = value[(i + 1)..];
                return after.Length == 0 || (char.IsWhiteSpace(after[0]) && after.TrimStart().StartsWith(Comment))
                    ? text.ToString()
                    : throw new FormatException("its frontmatter has text after a closing quote");
            }
            else if (c == '\\' && quote == '"' && next != '\0')
            {
                i += Escape(value.AsSpan(i + 1), text);
            }
            else
            {
                text.Append(c);
            }
        }
        throw new FormatException("a quoted value in its frontmatter has no closing quote");
    }
}
