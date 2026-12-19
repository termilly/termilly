using System.Diagnostics;

namespace Termilly.Core.Tests;

/// <summary>
/// The Linux package's scripts (installer/linux/postinst and postrm): a font family Termilly brings is linked into the
/// system's fonts only when the computer lacks it, an update keeps the links, and removing the package takes them out.
/// </summary>
public sealed class LinuxPackageFontsTests : IDisposable
{
    /// <summary>A family no computer has, and one every Linux desktop's fontconfig answers for.</summary>
    private const string Missing = "Termilly Test Family";
    private const string FontsVariable = "TERMILLY_FONTS";
    private const string LinksVariable = "TERMILLY_FONT_LINKS";
    private static readonly TimeSpan ScriptTimeout = TimeSpan.FromSeconds(30);

    private readonly string _root = Path.Combine(Path.GetTempPath(), "termilly-fonts-" + Guid.NewGuid().ToString("N"));
    private string Fonts => Path.Combine(_root, "fonts");
    private string Links => Path.Combine(_root, "links");

    public LinuxPackageFontsTests() => Directory.CreateDirectory(Path.Combine(Fonts, Missing));

    public void Dispose() => Directory.Delete(_root, true);

    [Fact]
    public void A_family_the_computer_lacks_is_linked_and_one_it_has_is_not()
    {
        if (!OperatingSystem.IsLinux() || InstalledFamily() is not { } installed)
        {
            return; // the package is Linux's; without fontconfig there's no family to tell apart
        }
        Directory.CreateDirectory(Path.Combine(Fonts, installed));

        Run("postinst", "configure");

        Assert.Equal(Path.Combine(Fonts, Missing), new DirectoryInfo(Path.Combine(Links, Missing)).LinkTarget);
        Assert.False(Directory.Exists(Path.Combine(Links, installed)));
    }

    [Fact]
    public void An_update_keeps_the_links_and_drops_one_whose_family_is_gone()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        const string dropped = "Termilly Dropped Family";
        Directory.CreateDirectory(Path.Combine(Fonts, dropped));
        Run("postinst", "configure");
        Directory.Delete(Path.Combine(Fonts, dropped));

        Run("postrm", "upgrade");
        Run("postinst", "configure");

        Assert.Equal([Missing], Directory.GetFileSystemEntries(Links).Select(Path.GetFileName));
    }

    [Fact]
    public void Removing_the_package_takes_the_links_out()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        Run("postinst", "configure");

        Run("postrm", "remove");

        Assert.False(Directory.Exists(Links));
        Assert.True(Directory.Exists(Path.Combine(Fonts, Missing)));
    }

    /// <summary>A family fontconfig lists on this computer, or null without fontconfig.</summary>
    private static string? InstalledFamily()
    {
        try
        {
            using var list = Process.Start(new ProcessStartInfo("fc-list", [":", "family"]) { RedirectStandardOutput = true })!;
            var first = list.StandardOutput.ReadToEnd().Split('\n', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault();
            list.WaitForExit();
            return first?.Split(',')[0].Trim();
        }
        catch (System.ComponentModel.Win32Exception)
        {
            return null; // no fc-list
        }
    }

    private void Run(string script, string action)
    {
        var start = new ProcessStartInfo("sh", [Path.Combine(RepoRoot(), "installer", "linux", script), action]);
        start.Environment[FontsVariable] = Fonts;
        start.Environment[LinksVariable] = Links;
        using var process = Process.Start(start)!;
        Assert.True(process.WaitForExit(ScriptTimeout), $"{script} {action} didn't end");
        Assert.Equal(0, process.ExitCode);
    }

    private static string RepoRoot()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, "Termilly.slnx")))
            {
                return dir.FullName;
            }
        }
        throw new DirectoryNotFoundException("The repository wasn't found above " + AppContext.BaseDirectory);
    }
}
