using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;

namespace Termilly.Setup.Engine;

/// <summary>Windows' icon cache, which Explorer, the taskbar and the Start menu draw icons from.</summary>
internal interface IIconCache
{
    /// <summary>Drops what is cached for one file or shortcut.</summary>
    void ItemChanged(string path);

    /// <summary>Tells the shell icons in general may have changed, so it redraws them.</summary>
    void AssociationsChanged();

    /// <summary>Rewrites the icon cache kept on disk.</summary>
    void Rebuild();
}

/// <summary>
/// After an update Windows keeps drawing the old icon: its cache is keyed by path and icon index, and both stay the
/// same when only the exe's icon changes. So setup clears the entries for Termilly.exe and its shortcuts.
/// </summary>
internal sealed class IconRefresh
{
    private readonly IIconCache _cache;

    public IconRefresh(IIconCache cache) => _cache = cache;

    public static IconRefresh OnWindows() => new(new WindowsIconCache());

    private const string TaskbarPins = @"Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar";

    /// <summary>Where the taskbar keeps the shortcut of a pinned Termilly.</summary>
    private static string TaskbarPin => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), TaskbarPins, InstalledFiles.Shortcut);

    /// <summary>Termilly.exe in <paramref name="dir"/> and everything that shows its icon: its shortcuts and a taskbar pin.</summary>
    public void RefreshFor(string dir, bool allUsers) => Refresh(new[]
    {
        Path.Combine(dir, InstalledFiles.App), Shell.StartMenuShortcut(allUsers), Shell.DesktopShortcut(allUsers), TaskbarPin,
    });

    /// <summary>Refreshes the icon of each of <paramref name="items"/> that exists, then the shell's cache as a whole.</summary>
    public void Refresh(IEnumerable<string> items)
    {
        foreach (var item in items.Where(File.Exists).Distinct(StringComparer.OrdinalIgnoreCase))
        {
            _cache.ItemChanged(item);
        }
        _cache.AssociationsChanged();
        _cache.Rebuild();
        Log.Write("asked Windows to refresh Termilly's icons");
    }
}

/// <summary>The shell's change notices and ie4uinit, which rebuilds the cache on disk.</summary>
internal sealed class WindowsIconCache : IIconCache
{
    private const int UpdateItem = 0x00002000;      // SHCNE_UPDATEITEM
    private const int AssocChanged = 0x08000000;    // SHCNE_ASSOCCHANGED
    private const uint IdList = 0x0000;             // SHCNF_IDLIST
    private const uint PathW = 0x0005;              // SHCNF_PATHW
    private const uint FlushNoWait = 0x3000;        // SHCNF_FLUSHNOWAIT: send now, never wait on a shell that hangs
    private const string RebuildTool = "ie4uinit.exe";
    private const string RebuildArgument = "-show";

    public void ItemChanged(string path) => SHChangeNotify(UpdateItem, PathW | FlushNoWait, path, IntPtr.Zero);

    public void AssociationsChanged() => SHChangeNotify(AssocChanged, IdList | FlushNoWait, IntPtr.Zero, IntPtr.Zero);

    public void Rebuild()
    {
        var tool = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), RebuildTool);
        if (!File.Exists(tool))
        {
            Log.Write($"{RebuildTool} not found, icon cache left to Windows");
            return;
        }
        try
        {
            // Not waited for: the icons are cosmetic, and an update at start shouldn't hold Termilly up for them.
            Process.Start(new ProcessStartInfo(tool, RebuildArgument) { UseShellExecute = false, CreateNoWindow = true })?.Dispose();
        }
        catch (Exception e) when (e is Win32Exception or InvalidOperationException)
        {
            Log.Write($"couldn't run {RebuildTool}: {e.Message}");
        }
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern void SHChangeNotify(int eventId, uint flags, string item1, IntPtr item2);

    [DllImport("shell32.dll")]
    private static extern void SHChangeNotify(int eventId, uint flags, IntPtr item1, IntPtr item2);
}
