using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Windows.Media;
using Microsoft.Win32;
using Termilly.Setup.Engine;

namespace TermillySetup.Tests;

/// <summary>The fonts setup brings: a family goes in only when the computer doesn't have it, and uninstall takes out only those.</summary>
public sealed class BundledFontsTests : IDisposable
{
    private const string Geist = "Geist";
    private const string DmSans = "DM Sans";
    private const string GeistRegular = "Geist-Regular.ttf";
    private const string GeistRegularTitle = "Geist Regular (TrueType)";
    private const string GeistBoldItalic = "Geist-BoldItalic.ttf";
    private const string DmSansRegular = "DMSans-Regular.ttf";

    private readonly string _root = Path.Combine(Path.GetTempPath(), "termilly-fonts-" + Guid.NewGuid().ToString("N"));
    private readonly FakeLibrary _library = new();
    private readonly FakeRecord _record = new();

    public BundledFontsTests()
    {
        foreach (var (family, file) in new[] { (Geist, GeistRegular), (Geist, GeistBoldItalic), (DmSans, DmSansRegular) })
        {
            Directory.CreateDirectory(Path.Combine(_root, family));
            File.WriteAllText(Path.Combine(_root, family, file), family);
        }
        // A family's licence sits beside its files and is not a font.
        File.WriteAllText(Path.Combine(_root, Geist, "OFL.txt"), "licence");
    }

    public void Dispose() => Directory.Delete(_root, true);

    [Fact]
    public void A_family_the_computer_lacks_is_installed_whole_and_remembered()
    {
        new BundledFonts(_library, _record).InstallMissing(_root);

        Assert.Equal(new[] { DmSansRegular, GeistBoldItalic, GeistRegular }, _library.Files.Keys.OrderBy(f => f, StringComparer.Ordinal));
        Assert.Equal("Geist Bold Italic (TrueType)", _library.Files[GeistBoldItalic]);
        Assert.Equal("DM Sans Regular (TrueType)", _library.Files[DmSansRegular]);
        Assert.Equal(_library.Files.Keys.OrderBy(f => f), _record.Files.OrderBy(f => f));
        Assert.Equal(1, _library.Announced);
    }

    [Fact]
    public void A_family_the_computer_has_is_left_alone()
    {
        _library.Present.Add(Geist);

        new BundledFonts(_library, _record).InstallMissing(_root);

        Assert.Equal(new[] { DmSansRegular }, _library.Files.Keys);
        Assert.Equal(new[] { DmSansRegular }, _record.Files);
    }

    [Fact]
    public void An_update_adds_nothing_and_keeps_what_setup_remembered()
    {
        var fonts = new BundledFonts(_library, _record);
        fonts.InstallMissing(_root);
        var remembered = _record.Files.ToList();
        _library.Present.UnionWith(new[] { Geist, DmSans });
        _library.Added = 0;
        _library.Announced = 0;

        fonts.InstallMissing(_root);

        Assert.Equal(0, _library.Added);
        Assert.Equal(0, _library.Announced);
        Assert.Equal(remembered, _record.Files);
    }

    [Fact]
    public void A_font_that_cannot_be_copied_does_not_stop_the_others()
    {
        _library.Refuses = GeistRegular;

        new BundledFonts(_library, _record).InstallMissing(_root);

        Assert.Equal(new[] { DmSansRegular, GeistBoldItalic }, _record.Files.OrderBy(f => f, StringComparer.Ordinal));
    }

    [Fact]
    public void A_setup_without_fonts_installs_none()
    {
        new BundledFonts(_library, _record).InstallMissing(Path.Combine(_root, "missing"));

        Assert.Empty(_library.Files);
        Assert.Empty(_record.Files);
    }

    [Fact]
    public void Uninstall_removes_the_fonts_setup_added_and_no_others()
    {
        _library.Present.Add(Geist);
        const string own = "Geist-Mine.ttf";
        _library.Files[own] = "the user's own";
        var fonts = new BundledFonts(_library, _record);
        fonts.InstallMissing(_root);

        fonts.RemoveInstalled();

        Assert.Equal(own, Assert.Single(_library.Files.Keys));
        Assert.Empty(_record.Files);
    }

    [Fact]
    public void Windows_gets_the_file_and_its_entry_and_loses_both_again()
    {
        var folder = Path.Combine(_root, "installed");
        var key = @"Software\Termilly-test-" + Guid.NewGuid().ToString("N");
        var place = new FontPlace(folder, RegistryHive.CurrentUser, key, FullPaths: true);
        var source = Directory.GetFiles(Path.Combine(RepoFonts(), Geist), GeistRegular).Single();
        var library = new WindowsFontLibrary(place);
        var installed = Path.Combine(folder, GeistRegular);
        try
        {
            library.Add(source, GeistRegularTitle);

            Assert.True(File.Exists(installed));
            Assert.Equal(installed, Listed(key, GeistRegularTitle));
        }
        finally
        {
            // Also when a check above fails: the font must not stay loaded from the test's folder.
            library.Remove(GeistRegular);
        }
        try
        {
            Assert.False(File.Exists(installed));
            Assert.Null(Listed(key, GeistRegularTitle));
        }
        finally
        {
            Registry.CurrentUser.DeleteSubKeyTree(key, throwOnMissingSubKey: false);
        }
    }

    [Fact]
    public void A_font_Windows_already_has_under_that_name_is_not_replaced()
    {
        var folder = Path.Combine(_root, "installed");
        var key = @"Software\Termilly-test-" + Guid.NewGuid().ToString("N");
        var library = new WindowsFontLibrary(new FontPlace(folder, RegistryHive.CurrentUser, key, FullPaths: true));
        var source = Path.Combine(_root, Geist, GeistRegular);
        Directory.CreateDirectory(folder);
        File.WriteAllText(Path.Combine(folder, GeistRegular), "somebody else's");
        try
        {
            Assert.Throws<IOException>(() => library.Add(source, GeistRegularTitle));

            Assert.Equal("somebody else's", File.ReadAllText(Path.Combine(folder, GeistRegular)));
            Assert.Null(Listed(key, GeistRegularTitle));

            using (var fonts = Registry.CurrentUser.CreateSubKey(key))
            {
                fonts.SetValue(GeistRegularTitle, "Other.ttf");
            }
            File.Delete(Path.Combine(folder, GeistRegular));

            Assert.Throws<IOException>(() => library.Add(source, GeistRegularTitle));

            Assert.False(File.Exists(Path.Combine(folder, GeistRegular)));
            Assert.Equal("Other.ttf", Listed(key, GeistRegularTitle));
        }
        finally
        {
            Registry.CurrentUser.DeleteSubKeyTree(key, throwOnMissingSubKey: false);
        }
    }

    /// <summary>What a test's font key lists under a title.</summary>
    private static object? Listed(string key, string title)
    {
        using var fonts = Registry.CurrentUser.OpenSubKey(key);
        return fonts?.GetValue(title);
    }

    [Fact]
    public void Every_font_folder_is_named_after_the_family_in_its_files_and_has_its_licence()
    {
        var families = Directory.GetDirectories(RepoFonts());
        Assert.Equal(new[] { DmSans, Geist, "Geist Mono", "JetBrains Mono NL" }, families.Select(Path.GetFileName).OrderBy(f => f, StringComparer.Ordinal));
        foreach (var dir in families)
        {
            Assert.True(File.Exists(Path.Combine(dir, "OFL.txt")), dir);
            var files = Directory.GetFiles(dir, BundledFonts.FontFiles);
            Assert.NotEmpty(files);
            foreach (var file in files)
            {
                var names = new GlyphTypeface(new Uri(file)).FamilyNames.Values;
                Assert.Contains(Path.GetFileName(dir), names);
            }
        }
    }

    /// <summary>The repository's fonts folder, found from where the tests run.</summary>
    private static string RepoFonts()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, "Termilly.slnx")))
            {
                return Path.Combine(dir.FullName, "fonts");
            }
        }
        throw new DirectoryNotFoundException("The repository's fonts folder wasn't found above " + AppContext.BaseDirectory);
    }

    /// <summary>A computer's fonts in memory: the families it has, and the files added to it with their titles.</summary>
    private sealed class FakeLibrary : IFontLibrary
    {
        public HashSet<string> Present { get; } = new(StringComparer.OrdinalIgnoreCase);
        public Dictionary<string, string> Files { get; } = new(StringComparer.OrdinalIgnoreCase);
        public string? Refuses { get; set; }
        public int Added { get; set; }
        public int Announced { get; set; }

        public bool Has(string family) => Present.Contains(family);

        public void Add(string file, string title)
        {
            if (Path.GetFileName(file) == Refuses)
            {
                throw new IOException("in use");
            }
            Files[Path.GetFileName(file)] = title;
            Added++;
        }

        public void Remove(string fileName) => Files.Remove(fileName);

        public void Announce() => Announced++;
    }

    private sealed class FakeRecord : IFontRecord
    {
        public IReadOnlyList<string> Files { get; private set; } = Array.Empty<string>();

        public IReadOnlyList<string> Read() => Files;

        public void Write(IReadOnlyList<string> files) => Files = files;
    }
}
