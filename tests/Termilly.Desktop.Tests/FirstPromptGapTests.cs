using System.Text;

namespace Termilly.Desktop.Tests;

/// <summary>cmd's empty line above its first prompt, left out; everything else passed on as it came.</summary>
public sealed class FirstPromptGapTests
{
    /// <summary>What ConPTY and cmd print before the first prompt, as captured from `cmd.exe /k "doskey …"`.</summary>
    private const string Setup =
        "\u001b[1t\u001b[c\u001b[?1004h\u001b[?9001h\u001b[?7l\u001b[?7h" +
        "\u001b]0;C:\\WINDOWS\\SYSTEM32\\cmd.exe - doskey  x=y\u001b\\\u001b]0;C:\\WINDOWS\\SYSTEM32\\cmd.exe\u001b\\";
    private const string Prompt = "\u001b]133;A;shell=cmd\u001b\\C:\\>\u001b]133;B\u001b\\";

    private static string Filtered(params string[] chunks)
    {
        var seen = new StringBuilder();
        var gap = new FirstPromptGap(data => seen.Append(data));
        foreach (var chunk in chunks)
        {
            gap.Print(chunk);
        }
        return seen.ToString();
    }

    [Fact]
    public void The_line_break_before_the_first_prompt_is_left_out()
    {
        Assert.Equal(Setup + Prompt, Filtered(Setup + "\r\n" + Prompt));
    }

    [Fact]
    public void Cut_into_single_characters_it_is_still_left_out()
    {
        var all = Setup + "\r\n" + Prompt;
        Assert.Equal(Setup + Prompt, Filtered([.. all.Select(c => c.ToString())]));
    }

    [Fact]
    public void Later_prompts_keep_their_empty_line()
    {
        var later = "dir\r\n file.txt\r\n\r\n" + Prompt;
        Assert.Equal(Setup + Prompt + later, Filtered(Setup + "\r\n" + Prompt, later));
    }

    [Fact]
    public void After_cmds_banner_nothing_is_left_out()
    {
        var all = "Microsoft Windows [Version 10.0.19045]\r\n\r\n" + Prompt;
        Assert.Equal(all, Filtered(all));
    }

    [Fact]
    public void Without_prompt_marks_nothing_is_left_out()
    {
        var all = Setup + "\r\nC:\\>";
        Assert.Equal(all, Filtered(all));
    }

    [Fact]
    public void A_query_after_the_line_break_goes_out_at_once_and_the_line_break_stays()
    {
        var seen = new StringBuilder();
        var gap = new FirstPromptGap(data => seen.Append(data));
        gap.Print(Setup + "\r\n\u001b[6n");
        Assert.Equal(Setup + "\r\n\u001b[6n", seen.ToString());
    }

    [Fact]
    public void Two_empty_lines_are_kept()
    {
        var all = Setup + "\r\n\r\n" + Prompt;
        Assert.Equal(all, Filtered(all));
    }
}
