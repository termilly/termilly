using System;
using Termilly.Desktop.Features;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>
/// A terminal started over in place (Restart, Reconnect) replaces its shell: the old shell's end comes late and is no
/// longer the terminal's, or a clean exit of the old one would close the terminal running the new one.
/// </summary>
public sealed class TerminalSessionsTests : IDisposable
{
    private static readonly SessionProfile Profile = new("bash", "bash", "/bin/bash", "bash", "/bin/bash -l", ProfileSources.Local);
    private readonly TerminalSessions _terminals = new();

    public void Dispose() => _terminals.Dispose();

    [Fact]
    public void The_latest_start_is_the_terminals_until_it_starts_again()
    {
        var first = _terminals.Starting("t1", Profile);
        Assert.True(_terminals.IsLatest(first));

        var second = _terminals.Starting("t1", Profile);
        Assert.False(_terminals.IsLatest(first));
        Assert.True(_terminals.IsLatest(second));
    }

    [Fact]
    public void Another_terminal_starting_leaves_this_one_alone()
    {
        var mine = _terminals.Starting("t1", Profile);
        _terminals.Starting("t2", Profile);
        Assert.True(_terminals.IsLatest(mine));
    }

    [Fact]
    public void A_closed_terminals_shell_still_ends_as_its_own()
    {
        var start = _terminals.Starting("t1", Profile);
        _terminals.Close("t1");
        Assert.True(_terminals.IsLatest(start));
    }
}
