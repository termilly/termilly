namespace Termilly.Desktop.Tests;

public sealed class NotificationsTests
{
    [Fact]
    public void Toast_text_is_escaped_and_opens_the_terminal()
    {
        var xml = Notifications.ToastXmlText("t1", "Needs you: <build> & \"deploy\"", "Allow Bash?");


        Assert.Contains("launch=\"terminal=t1\"", xml);
        Assert.Contains("Needs you: &lt;build&gt; &amp; &quot;deploy&quot;", xml);
        Assert.Contains("<text>Allow Bash?</text>", xml);
        // Windows' own parser accepts it.
        Assert.Equal("toast", Notifications.ToastXml("t1", "a", "b").DocumentElement.NodeName);
    }

    /// <summary>A terminal that allows everything: Windows shows its toast and plays nothing.</summary>
    [Fact]
    public void Only_a_silent_toast_turns_the_sound_off()
    {
        Assert.Empty(Notifications.ToastXml("t1", "a", "b").GetElementsByTagName("audio"));
        Assert.Equal("true", Notifications.ToastXml("t1", "a", "b", silent: true).GetElementsByTagName("audio").Single().Attributes.GetNamedItem("silent").NodeValue);
    }
}
