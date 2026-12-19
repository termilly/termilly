using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security;
using Microsoft.Win32;

namespace Termilly.Setup.Engine;

/// <summary>The computer's fonts, as setup uses them.</summary>
internal interface IFontLibrary
{
    /// <summary>Whether a font of this family is installed, for this user or for everyone.</summary>
    bool Has(string family);

    /// <summary>Installs a font file under the title Windows lists it by.</summary>
    void Add(string file, string title);

    /// <summary>Takes out a font file that <see cref="Add"/> put in.</summary>
    void Remove(string fileName);

    /// <summary>Tells running programs the fonts changed.</summary>
    void Announce();
}

/// <summary>The font files setup installed itself, kept so uninstall removes those and no others.</summary>
internal interface IFontRecord
{
    IReadOnlyList<string> Read();

    void Write(IReadOnlyList<string> files);
}

/// <summary>
/// The fonts Termilly brings along (the repository's fonts folder: one folder per family, named after it). A family
/// is installed only when the computer doesn't have it, and uninstall removes only what setup added.
/// </summary>
internal sealed class BundledFonts
{
    /// <summary>The font files in a family's folder (its licence is there too).</summary>
    public const string FontFiles = "*.ttf";
    /// <summary>What Windows puts after a TrueType font's name in its list.</summary>
    private const string TitleSuffix = " (TrueType)";
    private const string Italic = "Italic";
    /// <summary>Between a font file's family and its style, as in Geist-BoldItalic.ttf.</summary>
    private const char StyleSeparator = '-';

    private readonly IFontLibrary _library;
    private readonly IFontRecord _record;

    public BundledFonts(IFontLibrary library, IFontRecord record)
    {
        _library = library;
        _record = record;
    }

    /// <summary>The fonts of this user, or of every user of this computer.</summary>
    public static BundledFonts OnWindows(bool allUsers) =>
        new(new WindowsFontLibrary(FontPlace.For(allUsers)), new RegistryFontRecord(allUsers));

    /// <summary>Installs each family in <paramref name="fontsDir"/> the computer lacks. A font that fails is logged and skipped.</summary>
    public void InstallMissing(string fontsDir)
    {
        if (!Directory.Exists(fontsDir))
        {
            Log.Write($"no fonts to install ({fontsDir})");
            return;
        }
        var added = new List<string>();
        Attempt("reading the fonts to install", () =>
        {
            foreach (var dir in Directory.GetDirectories(fontsDir))
            {
                added.AddRange(InstallFamily(dir));
            }
        });
        if (added.Count == 0)
        {
            return;
        }
        Attempt("remembering the installed fonts", () => _record.Write(_record.Read().Union(added, StringComparer.OrdinalIgnoreCase).ToList()));
        _library.Announce();
    }

    /// <summary>The names of the files installed from a family's folder: none when the computer has the family.</summary>
    private List<string> InstallFamily(string dir)
    {
        var family = Path.GetFileName(dir);
        if (_library.Has(family))
        {
            Log.Write($"font {family}: already installed");
            return new List<string>();
        }
        var files = Directory.GetFiles(dir, FontFiles).Where(file => TryAdd(family, file)).Select(Path.GetFileName).ToList();
        Log.Write($"font {family}: installed {files.Count} files");
        return files;
    }

    /// <summary>Removes the fonts setup installed. One still in use stays, and is logged.</summary>
    public void RemoveInstalled()
    {
        var files = _record.Read();
        if (files.Count == 0)
        {
            return;
        }
        foreach (var file in files)
        {
            Attempt($"removing font {file}", () => _library.Remove(file));
        }
        Attempt("forgetting the installed fonts", () => _record.Write(Array.Empty<string>()));
        _library.Announce();
        Log.Write($"removed {files.Count} font files");
    }

    private bool TryAdd(string family, string file) => Attempt($"installing font {Path.GetFileName(file)}", () => _library.Add(file, Title(family, file)));

    /// <summary>"Geist Bold Italic (TrueType)" for Geist-BoldItalic.ttf: the name Windows lists the font by.</summary>
    private static string Title(string family, string file)
    {
        var name = Path.GetFileNameWithoutExtension(file);
        var style = name.Substring(name.LastIndexOf(StyleSeparator) + 1);
        if (style.EndsWith(Italic, StringComparison.Ordinal) && style.Length > Italic.Length)
        {
            style = style.Substring(0, style.Length - Italic.Length) + " " + Italic;
        }
        return $"{family} {style}{TitleSuffix}";
    }

    /// <summary>Fonts are a convenience: a file in use or a refused registry key is logged, and setup goes on.</summary>
    private static bool Attempt(string what, Action action)
    {
        try
        {
            action();
            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or SecurityException)
        {
            Log.Write($"{what} failed: {e.Message}");
            return false;
        }
    }
}

/// <summary>The record in setup's own registry key, beside the options the install was made with.</summary>
internal sealed class RegistryFontRecord : IFontRecord
{
    /// <summary>The value under <see cref="InstalledTermilly.SetupKey"/> with the installed font files' names.</summary>
    private const string FontsValue = "Fonts";

    private readonly RegistryHive _hive;

    public RegistryFontRecord(bool allUsers) => _hive = allUsers ? RegistryHive.LocalMachine : RegistryHive.CurrentUser;

    public IReadOnlyList<string> Read()
    {
        using var root = RegistryKey.OpenBaseKey(_hive, RegistryView.Registry64);
        using var key = root.OpenSubKey(InstalledTermilly.SetupKey);
        return key?.GetValue(FontsValue) as string[] ?? Array.Empty<string>();
    }

    public void Write(IReadOnlyList<string> files)
    {
        using var root = RegistryKey.OpenBaseKey(_hive, RegistryView.Registry64);
        if (files.Count == 0)
        {
            using var existing = root.OpenSubKey(InstalledTermilly.SetupKey, writable: true);
            existing?.DeleteValue(FontsValue, throwOnMissingValue: false);
            return;
        }
        using var key = root.CreateSubKey(InstalledTermilly.SetupKey);
        key.SetValue(FontsValue, files.ToArray(), RegistryValueKind.MultiString);
    }
}
