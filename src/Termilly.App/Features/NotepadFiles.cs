namespace Termilly.Desktop.Features;

/// <summary>A kind of file in a dialog's list of types: what it's called and its patterns ("*.md").</summary>
internal sealed record FileType(string Name, IReadOnlyList<string> Patterns);

/// <summary>The kinds of file the Notepad's Open and Save dialogs offer (Features/Notepad.cs), on every system.</summary>
internal static class NotepadFiles
{
    /// <summary>The pattern that matches any file; Windows' dialogs spell it "*.*".</summary>
    private const string AnyPattern = "*";
    private const string WindowsAnyPattern = "*.*";
    private const char PatternSeparator = ';';
    private const char FilterSeparator = '|';

    public static readonly FileType Text = new("Text files", ["*" + AppPaths.TextExtension]);
    public static readonly FileType Markdown = new("Markdown files", ["*.md", "*.markdown"]);
    public static readonly FileType Any = new("All files", [AnyPattern]);

    /// <summary>Saving starts on text files, as it always has.</summary>
    public static readonly IReadOnlyList<FileType> ToSave = [Text, Markdown, Any];

    /// <summary>Opening starts on any file: the Notepad says when one isn't text.</summary>
    public static readonly IReadOnlyList<FileType> ToOpen = [Any, Text, Markdown];

    /// <summary>The types as a Windows dialog's Filter: "Name (patterns)|patterns", one after another.</summary>
    public static string WindowsFilter(IEnumerable<FileType> types) =>
        string.Join(FilterSeparator, types.Select(t =>
        {
            var patterns = string.Join(PatternSeparator, t.Patterns.Select(p => p == AnyPattern ? WindowsAnyPattern : p));
            return $"{t.Name} ({patterns}){FilterSeparator}{patterns}";
        }));
}
