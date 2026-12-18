using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace Termilly.Desktop;

/// <summary>
/// Windows' "Show animations in Windows" (client-area animations), read fresh each time. Windows announces a change to
/// it as a setting change; Remote Desktop turns it off for its session and back on at the desk, so a switch between them
/// is a cue to look again as well.
/// </summary>
internal sealed class WindowsMotionSetting : IMotionSetting, IDisposable
{
    /// <summary>SystemParametersInfo: SPI_GETCLIENTAREAANIMATION.</summary>
    private const uint GetClientAreaAnimation = 0x1042;
    /// <summary>A session switch is looked at again after this, should Windows set the animations after announcing it.</summary>
    private static readonly TimeSpan SettledAfter = TimeSpan.FromSeconds(5);

    public WindowsMotionSetting()
    {
        SystemEvents.UserPreferenceChanged += OnPreferenceChanged;
        SystemEvents.SessionSwitch += OnSessionSwitch;
    }

    public event Action? Changed;

    public bool AnimationsOn => !SystemParametersInfo(GetClientAreaAnimation, 0, out var on, 0) || on; // unreadable: as Windows' default

    public void Dispose()
    {
        SystemEvents.UserPreferenceChanged -= OnPreferenceChanged;
        SystemEvents.SessionSwitch -= OnSessionSwitch;
    }

    private void OnPreferenceChanged(object? sender, UserPreferenceChangedEventArgs e) => Changed?.Invoke();

    /// <summary>Now, and once Windows has had time to set the session's animations (it may not have yet).</summary>
    private void OnSessionSwitch(object? sender, SessionSwitchEventArgs e)
    {
        Changed?.Invoke();
        _ = Task.Delay(SettledAfter).ContinueWith(_ => Changed?.Invoke(), TaskScheduler.Default);
    }

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SystemParametersInfo(uint action, uint param, [MarshalAs(UnmanagedType.Bool)] out bool value, uint winIni);
}
