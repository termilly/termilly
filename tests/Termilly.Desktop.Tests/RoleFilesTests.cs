using System.IO;
using Termilly.Desktop.Features;
using Termilly.Desktop.Teams;

namespace Termilly.Desktop.Tests;

public sealed class RoleFilesTests : IDisposable
{
    private readonly string _dir = Directory.CreateTempSubdirectory("termilly-roles").FullName;
    private readonly RoleFilesOnDisk _files;

    public RoleFilesTests() => _files = new RoleFilesOnDisk(Path.Combine(_dir, "home"));

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private string Make(string name, string text)
    {
        var path = Path.Combine(_dir, name);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, text);
        return path;
    }

    [Fact]
    public void What_is_exported_imports_back_the_same()
    {
        var role = new RoleFile("Docs writer", "Says \"hi\": a\\b\nand 'more'\t# not a comment", "sonnet", "\n\n  - one  \n\nTwo: ---\n---\nThree  \n\n");
        var path = Path.Combine(_dir, "out.md");

        _files.Write(path, role);

        Assert.Equal(role, _files.Read(path));
    }

    [Fact]
    public void An_export_too_large_to_import_is_not_written()
    {
        var path = Path.Combine(_dir, "big.md");

        Assert.Throws<TeamRuleException>(() => _files.Write(path, new RoleFile("x", null, null, new string('a', RoleFilesOnDisk.MaxBytes))));

        Assert.False(File.Exists(path));
    }

    [Fact]
    public void Comments_and_other_keys_are_allowed()
    {
        var role = RoleFile.Parse("---\n# mine\nname: \"docs\" # short\ntools:\n- Read\ncolor: \"red\" # mine\ntools2: [Read, \"a]\", it's] # all\nmore: {a: [1,\n  # why ]\n  2]}\nnote: >-\n  \"open\nmeta: # nested\n  a: 1\n\nmodel: opus # fast\ndescription:\n  # why\n  Docs\n---\nWrite.");

        Assert.Equal(new RoleFile("docs", "Docs", "opus", "Write."), role);
    }

    [Fact]
    public void A_plain_files_line_endings_survive_export_and_import()
    {
        const string Text = "\r\n# Role\r\n\r\nDo it.  \r\n\r\n\r\n";
        var path = Path.Combine(_dir, "out.md");

        _files.Write(path, _files.Read(Make("a.md", Text)));

        Assert.Equal(Text, _files.Read(path).Instructions);
    }

    [Theory]
    [InlineData("Write.\r", "Docs")]
    [InlineData("Write.\r\n", "One\r\nTwo\rThree\r")]
    [InlineData("Write.", "\r\n")]
    [InlineData("Write.", "  ")]
    public void Carriage_returns_survive_export_and_import(string instructions, string description)
    {
        var role = new RoleFile("docs", description, null, instructions);
        var path = Path.Combine(_dir, "out.md");

        _files.Write(path, role);

        Assert.Equal(role, _files.Read(path));
    }

    [Fact]
    public void Only_what_is_given_is_written()
    {
        Assert.Equal("---\nname: \"builder\"\n---\n\nBuild.\n", new RoleFile("builder", "", "", "Build.").Write());
    }

    [Theory]
    [InlineData("description: Use it: for docs", "Use it: for docs")]
    [InlineData("description: \"A \\\"b\\\": c\"", "A \"b\": c")]
    [InlineData("description: 'It''s here'", "It's here")]
    [InlineData("description: \"a\\/b \\u0041\\x42 \\\\q\"", "a/b AB \\q")]
    [InlineData("description: |\n  One\n  Two\ntools:\n  - Read", "One\nTwo")]
    [InlineData("description: >-\n  One\n  two\n\n  Three", "One two\nThree")]
    [InlineData("description: One\n  two", "One two")]
    [InlineData("description: |2-\n  One", "One")]
    [InlineData("description: >+2\n  One", "One")]
    public void The_common_forms_are_read(string line, string description)
    {
        var role = RoleFile.Parse($"{(char)0xFEFF}---\nname: docs\n{line}\nmodel: opus\n---\n\nWrite.\n".Replace("\n", "\r\n", StringComparison.Ordinal));

        Assert.Equal(new RoleFile("docs", description, "opus", "Write."), role);
    }

    [Fact]
    public void A_file_without_frontmatter_gives_only_instructions() =>
        Assert.Equal(new RoleFile(null, null, null, "\r\n# Role\r\nDo it.  \r\n\r\n"), _files.Read(Make("a.md", "\r\n# Role\r\nDo it.  \r\n\r\n")));

    [Theory]
    [InlineData("---\nname: x\nDo it.", "no closing ---")]
    [InlineData("---\nname: \"x\n---\nDo it.", "no closing quote")]
    [InlineData("---\nname: x\n---\n", "has no instructions")]
    [InlineData("---\ndescription: \"Docs\\q\"\n---\nDo it.", "unknown escape")]
    [InlineData("---\ndescription: \"Docs\\u12\"\n---\nDo it.", "unknown escape")]
    [InlineData("---\ndescription: [one,,two]\n---\nDo it.", "isn't written properly")]
    [InlineData("---\ntools: {a: 1,, b: 2}\n---\nDo it.", "isn't written properly")]
    [InlineData("---\ntools: [,a]\n---\nDo it.", "isn't written properly")]
    [InlineData("---\ndescription: [unterminated\n---\nDo it.", "isn't written properly")]
    [InlineData("---\ntools: {a: [1}\n---\nDo it.", "isn't written properly")]
    [InlineData("---\ntools: [a] b\n---\nDo it.", "isn't written properly")]
    [InlineData("---\ntools:\n  [Read,\n---\nDo it.", "isn't written properly")]
    [InlineData("---\ndescription: |oops\n---\nDo it.", "text after |")]
    [InlineData("---\ndescription: |++\n---\nDo it.", "text after |")]
    [InlineData("---\ndescription: >12\n---\nDo it.", "text after >")]
    [InlineData("---\ndescription: |-+\n---\nDo it.", "text after |")]
    [InlineData("---\ncolor: \"unterminated\n---\nDo it.", "no closing quote")]
    [InlineData("---\nname docs\n---\nDo it.", "isn't \"key: value\"")]
    [InlineData("---\nname: \"docs\" garbage\n---\nDo it.", "text after a closing quote")]
    [InlineData("a\0b", "isn't a text file")]
    public void A_broken_file_says_why(string text, string why)
    {
        var path = Make("bad.md", text);

        var error = Assert.Throws<TeamRuleException>(() => _files.Read(path));

        Assert.Contains(why, error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_too_large_or_missing_file_says_why()
    {
        var large = Make("large.md", new string('a', RoleFilesOnDisk.MaxBytes + 1));

        Assert.Equal("large.md is too large to import (over 64 KB).", Assert.Throws<TeamRuleException>(() => _files.Read(large)).Message);
        Assert.Equal("gone.md couldn't be read.", Assert.Throws<TeamRuleException>(() => _files.Read(Path.Combine(_dir, "gone.md"))).Message);
    }

    [Fact]
    public void The_team_folders_files_and_yours_are_listed()
    {
        Make("repo/.claude/agents/docs.md", "---\ndescription: Docs\n---\nWrite.");
        Make("home/.claude/agents/broken.md", "---\n");

        var groups = _files.List(Path.Combine(_dir, "repo"));

        Assert.Equal(["repo/.claude/agents", "~/.claude/agents"], groups.Select(g => g.Label));
        Assert.Equal([("docs.md", "Docs"), ("broken.md", "")], groups.SelectMany(g => g.Files).Select(f => (f.File, f.Description)));
        Assert.Single(_files.List(Path.Combine(_dir, "home")));
    }

    [Theory]
    [InlineData("Docs writer", "docs-writer.md")]
    [InlineData("../..", "role.md")]
    public void Export_offers_a_file_name(string name, string file) => Assert.Equal(file, RoleFilesHandler.FileName(name));
}
