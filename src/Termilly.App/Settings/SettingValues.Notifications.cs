namespace Termilly.Desktop;

/// <summary>The notification settings' values (Settings › Notifications): when news goes where, and the sounds.</summary>
internal static partial class SettingValues
{
    /// <summary>
    /// When a terminal's news goes to the notification center (js/inboxskip.js): always, or only while the terminal, its
    /// workspace or Termilly isn't in focus.
    /// </summary>
    public static class CenterWhen
    {
        public const string Always = "always";
        public const string Terminal = "terminal";
        public const string Workspace = "workspace";
        public const string App = "app";
        public const string Default = Always;
        public static readonly IReadOnlyList<string> All = [Always, Terminal, Workspace, App];
    }

    /// <summary>
    /// When the sounds play (js/sounds.js): the same choices as <see cref="CenterWhen"/>. By default only while the
    /// terminal's workspace isn't in focus, as before the setting.
    /// </summary>
    public static class SoundWhen
    {
        public const string Default = CenterWhen.Workspace;
        public static readonly IReadOnlyList<string> All = CenterWhen.All;
    }

    /// <summary>
    /// What a schedule's row in the notification center shows of its run's output (js/inboxschedule.js): its last line
    /// with a button for the whole of it, or its last lines.
    /// </summary>
    public static class ScheduleOutput
    {
        public const string LastLine = "last-line";
        public const string LastLines = "last-lines";
        public const string Default = LastLine;
        public static readonly IReadOnlyList<string> All = [LastLine, LastLines];
    }

    /// <summary>A notification sound: off, or one of the pings in wwwroot/sounds (ping-1.mp3…), by its file name.</summary>
    public static class Sound
    {
        public const string None = "none";
        public const string Ping1 = "ping-1";
        public const string Ping2 = "ping-2";
        public const string Ping3 = "ping-3";
        public const string Ping4 = "ping-4";
        public const string Ping5 = "ping-5";
        public static readonly IReadOnlyList<string> All = [None, Ping1, Ping2, Ping3, Ping4, Ping5];
    }

    /// <summary>How loud the sounds play, in percent (the slider in Settings › Notifications).</summary>
    public static class SoundVolume
    {
        public const int Min = 0;
        public const int Max = 100;
        public const int Default = 60;
    }
}
