using System.IO;
using System.Text;

namespace Termilly.Desktop.Tests;

public sealed class DisplayScaleTests
{
    /// <summary>What Termilly.exe's manifest says to follow each monitor's own scale.</summary>
    private const string PerMonitor = ">PerMonitorV2, PerMonitor</dpiAwareness>";

    // Without it Windows draws Termilly at the main monitor's scale and stretches the picture on any other: blurred,
    // and a window restored there comes out the wrong size (a 150% laptop on a dock with 100% monitors).
    [Fact]
    public void Termilly_follows_each_monitors_own_scale()
    {
        var manifest = Encoding.UTF8.GetString(File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "Termilly.exe")));

        Assert.Contains(PerMonitor, manifest, StringComparison.Ordinal);
    }
}
