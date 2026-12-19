using System.Collections.Concurrent;

namespace Termilly.Desktop;

/// <summary>
/// The terminals whose agent runs every command without asking ("Allow everything"): Termilly's permission hook answers
/// allow for them (AgentHooks). The page turns it on and off; a closed terminal is dropped.
/// </summary>
internal interface IAllowEverything
{
    /// <summary>Whether the terminal's agent may run every command without asking.</summary>
    bool Allows(string terminal);

    /// <summary>Turns it on or off for a terminal.</summary>
    void Set(string terminal, bool allowed);
}

/// <summary>The set, in memory: the page sends it again for the terminals it restores.</summary>
internal sealed class AllowEverythingTerminals : IAllowEverything
{
    private readonly ConcurrentDictionary<string, bool> _terminals = new();

    public bool Allows(string terminal) => _terminals.ContainsKey(terminal);

    public void Set(string terminal, bool allowed)
    {
        if (allowed)
        {
            _terminals[terminal] = true;
        }
        else
        {
            _terminals.TryRemove(terminal, out _);
        }
    }
}
