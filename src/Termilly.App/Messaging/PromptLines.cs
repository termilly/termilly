namespace Termilly.Desktop.Messaging;

// Prompts in a few words, for the lists that have no room for them (js/promptlines.js, Features/PromptLines.cs).

internal static partial class FromPage
{
    /// <summary>Short lines for prompts, each its first line, asked of the agent they went to.</summary>
    internal sealed record PromptLinesAsk(int Request = 0, string Agent = "", IReadOnlyList<string>? Prompts = null) : IPageMessage
    {
        public static string Type => "promptlines:ask";
    }
}

internal static partial class ToPage
{
    /// <summary>
    /// The short lines question Request got, by the prompts' places in it; null for one without. Those kept from before
    /// come first, the agent's with <paramref name="Done"/>.
    /// </summary>
    internal sealed record PromptLinesFound(int Request, IReadOnlyList<string?> Lines, bool Done) : IHostMessage
    {
        public static string Type => "promptlines:found";
    }
}
