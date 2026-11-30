using Termilly.Desktop.Features;

namespace Termilly.Desktop.Tests;

/// <summary>The file types the Notepad's Open and Save dialogs offer (Features/NotepadFiles.cs).</summary>
public sealed class NotepadFilesTests
{
    [Fact]
    public void Save_offers_text_then_markdown_then_any_file()
    {
        Assert.Equal(["Text files", "Markdown files", "All files"], NotepadFiles.ToSave.Select(t => t.Name));
    }

    [Fact]
    public void Open_offers_any_file_first_then_text_and_markdown()
    {
        Assert.Equal(["All files", "Text files", "Markdown files"], NotepadFiles.ToOpen.Select(t => t.Name));
    }

    [Fact]
    public void Markdown_files_are_md_and_markdown()
    {
        Assert.Equal(["*.md", "*.markdown"], NotepadFiles.Markdown.Patterns);
    }

    [Fact]
    public void The_windows_filter_names_each_type_and_its_patterns()
    {
        Assert.Equal(
            "Text files (*.txt)|*.txt|Markdown files (*.md;*.markdown)|*.md;*.markdown|All files (*.*)|*.*",
            NotepadFiles.WindowsFilter(NotepadFiles.ToSave));
    }
}
