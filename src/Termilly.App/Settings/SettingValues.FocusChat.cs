namespace Termilly.Desktop;

/// <summary>How wide a chat is in Focus (js/focuschat.js).</summary>
internal static partial class SettingValues
{
    /// <summary>How wide a chat is in Focus, in the middle of the window (js/focuschatrules.js has the widths).</summary>
    public static class FocusChatWidth
    {
        public const string Narrow = "narrow";
        public const string Normal = "normal";
        public const string Wide = "wide";
        public const string Default = Normal;
        public static readonly IReadOnlyList<string> All = [Narrow, Normal, Wide];
    }

    /// <summary>What stands left and right of a chat in Focus (js/focussides.js).</summary>
    public static class FocusChatSides
    {
        /// <summary>Nothing: the strip over the chat has its terminals.</summary>
        public const string None = "none";
        /// <summary>The prompts, with the one being read opened into its parts; the plan, the terminals and the branch.</summary>
        public const string Contents = "contents";
        /// <summary>A mark per prompt, with the list on hover; the terminals still at it and the total of the changes.</summary>
        public const string Edges = "edges";
        public const string Default = Contents;
        public static readonly IReadOnlyList<string> All = [None, Contents, Edges];
    }
}
