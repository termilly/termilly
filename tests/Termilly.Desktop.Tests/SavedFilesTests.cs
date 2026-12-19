using System.IO;
using System.Text.Json;
using Termilly.Desktop.Security;

namespace Termilly.Desktop.Tests;

/// <summary>
/// Files Termilly keeps (encrypted) after a sudden stop: a blue screen or a power cut can leave the newest save
/// damaged, its size right and its bytes zeros. The session, workspaces and To do lists then come back as they were
/// one save before, instead of not at all.
/// </summary>
public sealed class SavedFilesTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-tests", Guid.NewGuid().ToString("N"));
    private readonly Vault _vault;

    public SavedFilesTests() => _vault = Vault.Open(_dir);

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private static string Saved(int n) => JsonSerializer.Serialize(new { save = n });

    private static int? SaveOf(JsonDocument? doc) => doc?.RootElement.GetProperty("save").GetInt32();

    /// <summary>What a stop before the data reached the disk leaves: the file's new size, all zeros.</summary>
    private static void Damage(string path) => File.WriteAllBytes(path, new byte[new FileInfo(path).Length]);

    [Fact]
    public void A_file_kept_with_its_previous_save_reads_that_save_when_the_newest_is_damaged()
    {
        var path = _vault.PathOf("session.tms");
        _vault.WriteSealed(path, Saved(1), keepPrevious: true);
        _vault.WriteSealed(path, Saved(2), keepPrevious: true);
        Damage(path);

        using var doc = _vault.ReadJson(path);

        Assert.Equal(1, SaveOf(doc));
    }

    [Fact]
    public void An_undamaged_file_reads_its_newest_save()
    {
        var path = _vault.PathOf("session.tms");
        _vault.WriteSealed(path, Saved(1), keepPrevious: true);
        _vault.WriteSealed(path, Saved(2), keepPrevious: true);

        using var doc = _vault.ReadJson(path);

        Assert.Equal(2, SaveOf(doc));
    }

    [Fact]
    public void A_file_not_kept_with_its_previous_save_leaves_no_copy_beside_it()
    {
        var path = _vault.PathOf("clips.tmw");
        _vault.WriteSealed(path, Saved(1));
        _vault.WriteSealed(path, Saved(2));

        Assert.Equal([path], Directory.GetFiles(_dir, "clips.tmw*"));
    }

    [Fact]
    public void Saving_over_a_damaged_file_keeps_the_good_previous_save_and_not_the_damaged_one()
    {
        var path = _vault.PathOf("session.tms");
        _vault.WriteSealed(path, Saved(1), keepPrevious: true);
        _vault.WriteSealed(path, Saved(2), keepPrevious: true);
        Damage(path);
        _vault.WriteSealed(path, Saved(3), keepPrevious: true);
        Damage(path);

        using var doc = _vault.ReadJson(path);

        Assert.Equal(1, SaveOf(doc));
    }

    [Fact]
    public void A_stop_between_the_two_renames_reads_the_previous_save()
    {
        var path = _vault.PathOf("session.tms");
        _vault.WriteSealed(path, Saved(1), keepPrevious: true);
        _vault.WriteSealed(path, Saved(2), keepPrevious: true);
        File.Move(path, AppPaths.PreviousOf(path), overwrite: true);

        using var doc = _vault.ReadJson(path);

        Assert.Equal(2, SaveOf(doc));
    }

    [Fact]
    public void A_damaged_file_with_no_previous_save_reads_as_none()
    {
        var path = _vault.PathOf("session.tms");
        _vault.WriteSealed(path, Saved(1), keepPrevious: true);
        Damage(path);

        Assert.Null(_vault.ReadJson(path));
    }
}
