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
}
