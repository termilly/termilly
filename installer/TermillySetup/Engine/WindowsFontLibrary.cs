using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Media;
using Microsoft.Win32;

namespace Termilly.Setup.Engine;

/// <summary>
/// Where Windows keeps installed fonts: the folder with the files and the registry key that lists them. A user's own
/// fonts are listed by their full path, everyone's by the file's name alone.
/// </summary>
internal sealed record FontPlace(string Folder, RegistryHive Hive, string Key, bool FullPaths)
{
    private const string FontsKey = @"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts";
    /// <summary>A user's own fonts folder, under Local AppData.</summary>
    private static readonly string[] UserFonts = { "Microsoft", "Windows", "Fonts" };

    public static FontPlace For(bool allUsers) => allUsers
        ? new FontPlace(Environment.GetFolderPath(Environment.SpecialFolder.Fonts), RegistryHive.LocalMachine, FontsKey, FullPaths: false)
        : new FontPlace(Path.Combine(new[] { Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData) }.Concat(UserFonts).ToArray()),
            RegistryHive.CurrentUser, FontsKey, FullPaths: true);
}

/// <summary>Windows' fonts: files in a <see cref="FontPlace"/>, loaded at once so programs see them without signing out.</summary>
internal sealed class WindowsFontLibrary : IFontLibrary
{
    /// <summary>WM_FONTCHANGE: the installed fonts changed.</summary>
    private const uint FontChange = 0x001D;

    private readonly FontPlace _place;
    /// <summary>Every family Windows has, this user's and everyone's, read once (reading them is slow).</summary>
    private readonly Lazy<HashSet<string>> _families = new(() =>
        new HashSet<string>(Fonts.SystemFontFamilies.SelectMany(f => f.FamilyNames.Values.Concat(new[] { f.Source })), StringComparer.OrdinalIgnoreCase));

    public WindowsFontLibrary(FontPlace place) => _place = place;

    public bool Has(string family) => _families.Value.Contains(family);

    public void Add(string file, string title)
    {
        Directory.CreateDirectory(_place.Folder);
        var installed = Path.Combine(_place.Folder, Path.GetFileName(file));
        using var root = RegistryKey.OpenBaseKey(_place.Hive, RegistryView.Registry64);
        using var key = root.CreateSubKey(_place.Key);
        // A file or entry of that name is somebody else's font (one this session doesn't list yet): never replaced,
        // or uninstall would later remove what setup didn't bring.
        if (key.GetValue(title) is not null)
        {
            throw new IOException($"Windows already lists a font as {title}");
        }
        File.Copy(file, installed, overwrite: false);
        try
        {
            key.SetValue(title, _place.FullPaths ? installed : Path.GetFileName(installed));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            File.Delete(installed); // not left behind where nothing lists it
            throw;
        }
        if (AddFontResource(installed) == 0)
        {
            // Installed all the same: Windows loads it at the next sign-in.
            Log.Write($"{installed} isn't loaded yet");
        }
    }

    public void Remove(string fileName)
    {
        var installed = Path.Combine(_place.Folder, fileName);
        RemoveFontResource(installed);
        try
        {
            if (File.Exists(installed))
            {
                File.Delete(installed);
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // A program has it open: it stays installed as it was, entry and all.
            _ = AddFontResource(installed);
            throw;
        }
        using var root = RegistryKey.OpenBaseKey(_place.Hive, RegistryView.Registry64);
        using var key = root.OpenSubKey(_place.Key, writable: true);
        foreach (var title in key?.GetValueNames() ?? Array.Empty<string>())
        {
            if (key!.GetValue(title) is string listed && IsFile(listed, installed))
            {
                key.DeleteValue(title, throwOnMissingValue: false);
            }
        }
    }

    public void Announce() => Shell.TellEveryWindow(FontChange);

    /// <summary>Whether a font's registry entry (a full path, or a name in the fonts folder) is this file.</summary>
    private bool IsFile(string listed, string installed) =>
        string.Equals(Path.Combine(_place.Folder, listed), installed, StringComparison.OrdinalIgnoreCase);

    [DllImport("gdi32.dll", CharSet = CharSet.Unicode)]
    private static extern int AddFontResource(string path);

    [DllImport("gdi32.dll", CharSet = CharSet.Unicode)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool RemoveFontResource(string path);
}
