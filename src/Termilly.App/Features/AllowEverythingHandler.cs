using Termilly.Desktop.Messaging;

namespace Termilly.Desktop.Features;

/// <summary>"Allow everything" for a terminal: the page turns it on and off, and it ends when the terminal closes.</summary>
internal sealed class AllowEverythingHandler : IMessageHandler
{
    private readonly IAllowEverything _allowed;

    public AllowEverythingHandler(IAllowEverything allowed, TerminalSessions terminals)
    {
        _allowed = allowed;
        terminals.Closed += terminal => allowed.Set(terminal, false);
    }

    public void Register(MessageRouter router) =>
        router.On<FromPage.AllowEverything>(m => _allowed.Set(m.Id, m.On));
}
