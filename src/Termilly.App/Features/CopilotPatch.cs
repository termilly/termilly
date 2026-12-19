namespace Termilly.Desktop.Features;

/// <summary>What a patch changes to one file.</summary>
internal enum PatchKind
{
    Add,
    Update,
    Delete,
}

/// <summary>One file of a patch: its path, what's done to it, the diff lines to show and how many it adds and removes.</summary>
internal sealed record PatchedFile(string Path, PatchKind Kind, IReadOnlyList<string> Diff, int Added, int Removed);

/// <summary>
/// The patch text Copilot's apply_patch tool takes ("*** Begin Patch", then "*** Add File: path" with its lines each
/// starting +, "*** Update File: path" with @@ hunks, "*** Delete File: path").
/// </summary>
internal static class CopilotPatch
{
    private const string AddMark = "*** Add File: ";
    private const string UpdateMark = "*** Update File: ";
    private const string DeleteMark = "*** Delete File: ";
    private const string MoveMark = "*** Move to: ";
    private const string AnyMark = "*** ";
    private const string HunkMark = "@@";
    private const char AddedLine = '+';
    private const char RemovedLine = '-';

    public static IReadOnlyList<PatchedFile> Parse(string? patch)
    {
        var files = new List<PatchedFile>();
        string? path = null;
        var kind = PatchKind.Update;
        var diff = new List<string>();
        void Finish()
        {
            if (path is not null)
            {
                files.Add(new PatchedFile(path, kind, diff.ToList(), diff.Count(l => l.StartsWith(AddedLine)), diff.Count(l => l.StartsWith(RemovedLine))));
            }
            diff.Clear();
        }
        foreach (var line in (patch ?? "").Split('\n').Select(l => l.TrimEnd('\r')))
        {
            if (line.StartsWith(MoveMark, StringComparison.Ordinal))
            {
                continue; // the file's hunks go on under its new name
            }
            if (line.StartsWith(AnyMark, StringComparison.Ordinal))
            {
                Finish();
                (path, kind) = line switch
                {
                    _ when line.StartsWith(AddMark, StringComparison.Ordinal) => (line[AddMark.Length..].Trim(), PatchKind.Add),
                    _ when line.StartsWith(UpdateMark, StringComparison.Ordinal) => (line[UpdateMark.Length..].Trim(), PatchKind.Update),
                    _ when line.StartsWith(DeleteMark, StringComparison.Ordinal) => (line[DeleteMark.Length..].Trim(), PatchKind.Delete),
                    _ => (null, kind),
                };
            }
            else if (path is not null && (kind != PatchKind.Update || line.StartsWith(HunkMark, StringComparison.Ordinal) || diff.Count > 0))
            {
                diff.Add(line);
            }
        }
        Finish();
        return files;
    }
}
