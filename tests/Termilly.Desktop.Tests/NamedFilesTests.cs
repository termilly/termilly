using System.IO;

namespace Termilly.Desktop.Tests;

/// <summary>The files an agent names without saying where they are (NamedFiles.cs).</summary>
public sealed class NamedFilesTests : IDisposable
{
    private readonly string _dir = Directory.CreateTempSubdirectory("termilly-named-").FullName;
    private readonly string _repo;
    private readonly string _projects;
    private readonly NamedFiles _files;

    public NamedFilesTests()
    {
        _repo = Directory.CreateDirectory(Path.Combine(_dir, "my.repo")).FullName;
        _projects = Path.Combine(_dir, "projects");
        _files = new(TestServices.Git, TimeProvider.System, _projects);
        TestServices.Git.Text(_repo, "init", "-q");
    }

    public void Dispose()
    {
        foreach (var file in new DirectoryInfo(_dir).EnumerateFiles("*", SearchOption.AllDirectories))
        {
            file.Attributes = FileAttributes.Normal;
        }
        Directory.Delete(_dir, recursive: true);
    }

    private static string Write(params string[] parts)
    {
        var path = Path.Combine(parts);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, "x");
        return path;
    }

    [Fact]
    public void A_name_or_the_end_of_a_path_is_found_in_the_repository_the_nearest_first()
    {
        var deep = Write(_repo, "a", "b", "app.css");
        var near = Write(_repo, "web", "app.css");

        Assert.Equal(new ResolvedPath(near, 12, null), _files.Find("app.css:12", null, _repo));
        Assert.Equal(deep, _files.Find("b/app.css", _repo)?.Path);
        Assert.Null(_files.Find("p.css", _repo));
        Assert.Null(_files.Find("../app.css", _repo));
    }

    [Fact]
    public void Ignored_files_are_left_out()
    {
        Write(_repo, "out", "app.js");
        File.WriteAllText(Path.Combine(_repo, ".gitignore"), "out/\n");

        Assert.Null(_files.Find("app.js", _repo));
        Assert.Equal(Path.Combine(_repo, ".gitignore"), _files.Find(".gitignore", _repo)?.Path);
    }

    [Fact]
    public void Claudes_notes_for_the_folder_are_found_when_the_project_has_no_such_file()
    {
        var project = System.Text.RegularExpressions.Regex.Replace(_repo, "[^a-zA-Z0-9]", "-");
        var note = Write(_projects, project, "memory", "MEMORY.md");
        Assert.Equal(note, _files.Find("MEMORY.md", _repo)?.Path);
        Assert.Null(_files.Find("MEMORY.md", _dir));
    }
}
