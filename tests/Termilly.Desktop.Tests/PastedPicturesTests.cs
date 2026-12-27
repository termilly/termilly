using System.IO;
using Termilly.Desktop.Features;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Tests;

public sealed class PastedPicturesTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-tests", Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(_dir))
        {
            Directory.Delete(_dir, recursive: true);
        }
    }

    [Fact]
    public void A_pasted_picture_is_saved_with_its_kind_and_the_same_one_once()
    {
        var pictures = new PastedPictures(_dir);
        var file = pictures.Save([1, 2, 3], MediaTypes.Png);

        Assert.Equal([1, 2, 3], File.ReadAllBytes(file));
        Assert.EndsWith(".png", file, StringComparison.Ordinal);
        Assert.Equal(file, pictures.Save([1, 2, 3], MediaTypes.Png));
        Assert.StartsWith(".jp", Path.GetExtension(pictures.Save([4], MediaTypes.Jpeg)), StringComparison.Ordinal);
    }

    [Fact]
    public void The_same_picture_pasted_twice_can_be_saved_at_once()
    {
        var pictures = new PastedPictures(_dir);
        var bytes = new byte[2_000_000];

        Parallel.For(0, 16, _ => pictures.Save(bytes, MediaTypes.Png));

        Assert.Single(Directory.GetFiles(_dir));
    }

    [Fact]
    public void Nothing_but_a_picture_is_saved()
    {
        var pictures = new PastedPictures(_dir);

        Assert.Throws<InvalidDataException>(() => pictures.Save([1], MediaTypes.Svg));
        Assert.Throws<InvalidDataException>(() => pictures.Save([], MediaTypes.Png));
        Assert.False(Directory.Exists(_dir));
    }

    [Fact]
    public void Pictures_go_after_a_week_and_other_files_stay()
    {
        var pictures = new PastedPictures(_dir);
        var old = pictures.Save([1], MediaTypes.Jpeg);
        var fresh = pictures.Save([2], MediaTypes.Png);
        var other = pictures.Write("notes.txt", [3]);
        File.SetLastWriteTimeUtc(old, DateTime.UtcNow.AddDays(-8));
        File.SetLastWriteTimeUtc(other, DateTime.UtcNow.AddDays(-8));

        pictures.Sweep();

        Assert.Equal((false, true, true), (File.Exists(old), File.Exists(fresh), File.Exists(other)));
    }
}
