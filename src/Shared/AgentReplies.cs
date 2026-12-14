namespace Termilly.Shared;

/// <summary>
/// An agent's whole last reply, passed beside its cut message (HookMessage.Fields.Reply) for the notification center,
/// and kept with its history (js/inboxhistory.js reads these through js/constants.js).
/// </summary>
internal static class AgentReplies
{
    /// <summary>The most of a reply passed on, in characters.</summary>
    public const int MaxChars = 12000;

    /// <summary>
    /// The most a reply may take in the hook's one-line message, as JSON (non-ASCII is escaped, up to six characters
    /// each): well under the app's longest line (AgentHooks.MaxLine), so the event itself always arrives.
    /// </summary>
    public const int MaxJson = 32768;

    /// <summary>How many of the newest notifications keep their reply in the saved history; older ones keep their line.</summary>
    public const int KeptInHistory = 50;
}
