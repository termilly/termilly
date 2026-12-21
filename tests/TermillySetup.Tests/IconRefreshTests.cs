using System;
using System.Collections.Generic;
using System.IO;
using Termilly.Setup.Engine;

namespace TermillySetup.Tests;

/// <summary>After an update Windows must show the new icon, not the one it cached for the same exe.</summary>
public class IconRefreshTests
{
    private sealed class RecordingCache : IIconCache
    {
        public List<string> Calls { get; } = new();

        public void ItemChanged(string path) => Calls.Add("item " + path);

        public void AssociationsChanged() => Calls.Add("associations");

        public void Rebuild() => Calls.Add("rebuild");
    }

    [Fact]
    public void Each_file_that_exists_is_refreshed_once_then_the_whole_cache()
    {
        var root = Path.Combine(Path.GetTempPath(), "termilly-icons-" + Guid.NewGuid().ToString("N"));
        var exe = Path.Combine(root, "Termilly.exe");
        var shortcut = Path.Combine(root, "Termilly.lnk");
        var missing = Path.Combine(root, "Desktop.lnk");
        try
        {
            Directory.CreateDirectory(root);
            File.WriteAllText(exe, "");
            File.WriteAllText(shortcut, "");
            var cache = new RecordingCache();

            new IconRefresh(cache).Refresh(new[] { exe, shortcut, missing, exe.ToUpperInvariant() });

            Assert.Equal(new[] { "item " + exe, "item " + shortcut, "associations", "rebuild" }, cache.Calls);
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }
}
