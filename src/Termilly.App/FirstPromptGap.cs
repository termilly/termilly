using System.Text;

namespace Termilly.Desktop;

/// <summary>
/// Passes a cmd terminal's output on. cmd prints a line break before each prompt, so started with /k
/// (SessionLaunch.CmdWithPowerShell, which hides its banner) its first prompt sits under an empty line. This leaves out
/// that one line break when only terminal settings came before it and a prompt mark follows right after; later prompts
/// keep theirs. Only the line break is ever held, so a terminal query is never held back from its answer.
/// </summary>
internal sealed class FirstPromptGap(Action<string> output)
{
    private const char Escape = '\u001b';
    private const char Bell = '\u0007';
    private const char ControlSequence = '[';
    private const char OperatingSystemCommand = ']';
    private const char StringTerminator = '\\';
    /// <summary>A control sequence's last character is one of these.</summary>
    private const char FinalFirst = '@', FinalLast = '~';
    private const string LineBreak = "\r\n";
    /// <summary>Where a prompt starts (SessionLaunch.CmdPrompt).</summary>
    private const string PromptMark = "\u001b]133;A";
    /// <summary>A sequence this long with no end is not one: the output goes on as it is.</summary>
    private const int LongestSequence = 4096;

    private bool _done;
    /// <summary>The start of an escape sequence that the next chunk ends.</summary>
    private string _partial = "";
    /// <summary>The line break held back, or its first half.</summary>
    private string _gap = "";

    /// <summary>The shell's next output, from its one reader, in order.</summary>
    public void Print(string data)
    {
        var send = _done ? data : Filter(_partial + data);
        if (send.Length > 0)
        {
            output(send);
        }
    }

    private string Filter(string text)
    {
        _partial = "";
        var sent = new StringBuilder();
        var at = 0;
        while (at < text.Length)
        {
            if (text[at] == Escape)
            {
                var end = SequenceEnd(text, at);
                if (end < 0)
                {
                    return Unfinished(sent, text[at..]);
                }
                var sequence = text[at..end];
                if (sequence.StartsWith(PromptMark, StringComparison.Ordinal))
                {
                    return Finish(sent, _gap == LineBreak ? "" : _gap, text[at..]);
                }
                if (_gap.Length > 0)
                {
                    return Finish(sent, _gap, text[at..]);
                }
                sent.Append(sequence);
                at = end;
            }
            else if (LineBreak.StartsWith(_gap + text[at], StringComparison.Ordinal))
            {
                _gap += text[at];
                at++;
            }
            else
            {
                return Finish(sent, _gap, text[at..]);
            }
        }
        return sent.ToString();
    }

    /// <summary>An escape sequence the chunk cut off: kept for the next, unless it's too long to be one.</summary>
    private string Unfinished(StringBuilder sent, string rest)
    {
        if (rest.Length > LongestSequence)
        {
            return Finish(sent, _gap, rest);
        }
        _partial = rest;
        return sent.ToString();
    }

    /// <summary>The first prompt or text came: what was held goes out (the line break as <paramref name="gap"/>), then the rest as it is.</summary>
    private string Finish(StringBuilder sent, string gap, string rest)
    {
        sent.Append(gap).Append(rest);
        _done = true;
        _gap = "";
        return sent.ToString();
    }

    /// <summary>Where the escape sequence at <paramref name="start"/> ends (just past it), or -1 when the text stops first.</summary>
    private static int SequenceEnd(string text, int start)
    {
        if (start + 1 >= text.Length)
        {
            return -1;
        }
        switch (text[start + 1])
        {
            case ControlSequence:
                for (var i = start + 2; i < text.Length; i++)
                {
                    if (text[i] is >= FinalFirst and <= FinalLast)
                    {
                        return i + 1;
                    }
                }
                return -1;
            case OperatingSystemCommand:
                for (var i = start + 2; i < text.Length; i++)
                {
                    if (text[i] == Bell)
                    {
                        return i + 1;
                    }
                    if (text[i] == Escape && i + 1 < text.Length && text[i + 1] == StringTerminator)
                    {
                        return i + 2;
                    }
                }
                return -1;
            default:
                return start + 2;
        }
    }
}
