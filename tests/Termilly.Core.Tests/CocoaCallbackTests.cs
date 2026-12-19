using System.Runtime.Versioning;
using Termilly.Linux;

namespace Termilly.Core.Tests;

/// <summary>No error gets out of a method Cocoa calls (CocoaCallback).</summary>
[SupportedOSPlatform("linux")] // calls nothing of the system: runs anywhere
[SupportedOSPlatform("macos")]
public sealed class CocoaCallbackTests
{
    private static readonly InvalidOperationException Bug = new("a bug");

    [Fact]
    public void The_answer_comes_back_and_nothing_is_logged() =>
        Assert.True(CocoaCallback.Answer(() => true, otherwise: false, _ => Assert.Fail("logged")));

    [Fact]
    public void An_error_is_logged_and_the_other_answer_given()
    {
        Exception? logged = null;
        Assert.False(CocoaCallback.Answer(() => throw Bug, otherwise: false, e => logged = e));
        Assert.Same(Bug, logged);
    }

    [Fact]
    public void An_error_while_logging_stays_in_too() =>
        Assert.False(CocoaCallback.Answer(() => throw Bug, otherwise: false, _ => throw new ArgumentException("no log")));
}
