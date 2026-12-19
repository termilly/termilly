using System.Security.Cryptography;
using System.Text;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>What git can be stopped in the middle of, by a conflict: its own word for each.</summary>
internal static class MergeKinds
{
    public const string Merge = "merge";
    public const string Rebase = "rebase";
    public const string CherryPick = "cherry-pick";
    public const string Revert = "revert";
}

/// <summary>A repository in the middle of a merge (or rebase, cherry-pick, revert): what comes in, into which branch.</summary>
/// <param name="Into">The branch checked out; empty when none is (a rebase works on a detached HEAD).</param>
/// <param name="From">What is being merged in, by name when git has one, else its short hash.</param>
internal sealed record GitMergeState(string Kind, string Into, string From);

/// <summary>A piece of a conflicted file: lines both sides agree on (<see cref="Same"/>), or a conflict with each side's lines.</summary>
internal sealed record ConflictPart(IReadOnlyList<string>? Same, IReadOnlyList<string>? Ours = null, IReadOnlyList<string>? Theirs = null);

/// <summary>A conflicted file written: the version it is now, and whether it was staged (every conflict settled).</summary>
internal sealed record GitResolved(string Version, bool Staged);

/// <summary>
/// A conflicted file as the Git window shows it: its parts, the names git gave each side, and a version that a
/// resolution must still match (so what an editor wrote meanwhile isn't written over).
/// </summary>
internal sealed record GitConflictFile(string Path, string OursLabel, string TheirsLabel, IReadOnlyList<ConflictPart> Parts, string Version);

/// <summary>
/// Merge conflicts in the Git window (#113): what the repository is in the middle of, each conflicted file read from
/// git's conflict markers, a resolution written and staged, and Abort. Through a <see cref="GitRunner"/>, so it works
/// on this PC and on an SSH terminal's server alike.
/// </summary>
internal static class GitConflicts
{
    /// <summary>The marker lines git writes (merge.conflictStyle merge, diff3 or zdiff3), each followed by a space and a label or nothing.</summary>
    private const string OursMark = "<<<<<<<";
    private const string BaseMark = "|||||||";
    private const string SplitMark = "=======";
    private const string TheirsMark = ">>>>>>>";
    private const string Changed = "The file changed since it was shown: look at it again.";
    private const string Missing = "missing";
    private const string ShortHash = "--short";
    private const string NameOnly = "--name-only";
    private const string NoName = "undefined";
    private const string RemotesPrefix = "remotes/";
    private const string AbortOption = "--abort";
    /// <summary>A path as itself, not a pattern: a file named "a*.txt" is that file only.</summary>
    private const string LiteralPath = ":(literal)";
    /// <summary>The biggest file settled here (an SSH server is asked for at most this much).</summary>
    private const long LargestFile = 64L * 1024 * 1024;
    private const string Ambiguous = "A line in a conflict looks like git's own ======= marker, so its sides can't be told apart here: settle it in an editor.";

    /// <summary>The ref git keeps while it's stopped, for each kind, in the order looked for.</summary>
    private static readonly (string Head, string Kind)[] Heads =
    [
        ("MERGE_HEAD", MergeKinds.Merge), ("REBASE_HEAD", MergeKinds.Rebase),
        ("CHERRY_PICK_HEAD", MergeKinds.CherryPick), ("REVERT_HEAD", MergeKinds.Revert),
    ];

    // ---- What the repository is in the middle of ----

    /// <summary>The merge (or rebase, cherry-pick, revert) under way, or null. One git call when there's none.</summary>
    public static GitMergeState? State(string root, string? branch, GitRunner git)
    {
        var input = string.Join('\n', Heads.Select(h => h.Head)) + "\n";
        var lines = Encoding.UTF8.GetString(git.WithInput(root, [GitCommands.CatFile, "--batch-check"], input)).Split('\n');
        for (var i = 0; i < Heads.Length && i < lines.Length; i++)
        {
            if (!lines[i].TrimEnd().EndsWith(Missing, StringComparison.Ordinal))
            {
                return new GitMergeState(Heads[i].Kind, branch ?? "", NameOf(root, Heads[i].Head, git));
            }
        }
        return null;
    }

    /// <summary>A branch's name for the commit (without "remotes/"), else its short hash.</summary>
    private static string NameOf(string root, string head, GitRunner git)
    {
        var name = GitView.Text(git, root, "name-rev", NameOnly, "--no-undefined", "--always", head).Trim();
        if (name.Length == 0 || name == NoName || name.Contains('~') || name.Contains('^'))
        {
            return GitView.Text(git, root, GitCommands.RevParse, ShortHash, head).Trim();
        }
        return name.StartsWith(RemotesPrefix, StringComparison.Ordinal) ? name[RemotesPrefix.Length..] : name;
    }

    // ---- A conflicted file ----

    /// <summary>The conflicted file, read from its markers. Refused when it has none (or they're broken), or it isn't text.</summary>
    public static GitConflictFile Read(string root, string? path, long maxBytes, GitRunner git)
    {
        var file = git.CheckPath(root, path);
        var blob = git.ReadFile(root, file, maxBytes);
        var text = blob.Text() ?? throw new InvalidOperationException(blob.TooLarge ? "The file is too big to show here." : "The file isn't text: settle it with git.");
        var (ours, theirs, parts) = Parse(text);
        return new GitConflictFile(file, ours, theirs, parts, VersionOf(blob.Bytes!));
    }

    /// <summary>
    /// A file's text as parts: the lines both sides agree on, and each conflict's two sides (a diff3 conflict's
    /// common-ancestor lines left out). Returns the labels of the first conflict's sides too.
    /// </summary>
    internal static (string Ours, string Theirs, IReadOnlyList<ConflictPart> Parts) Parse(string text)
    {
        var parser = new MarkerParser();
        foreach (var line in Lines(text))
        {
            parser.Add(line);
        }
        return parser.Finish();
    }

    /// <summary>The text's lines without their endings; a last line break makes no empty line after it.</summary>
    private static IEnumerable<string> Lines(string text)
    {
        var lines = text.Split('\n');
        var count = text.EndsWith('\n') ? lines.Length - 1 : lines.Length;
        return lines.Take(count).Select(l => l.TrimEnd('\r'));
    }

    /// <summary>Reads marker lines one at a time: where each conflict and each of its sides begins and ends.</summary>
    private sealed class MarkerParser
    {
        private enum Where { Same, Ours, Base, Theirs }

        private readonly List<ConflictPart> _parts = [];
        private List<string> _same = [];
        private List<string> _ours = [];
        private List<string> _theirs = [];
        private Where _where = Where.Same;
        private string? _oursLabel;
        private string? _theirsLabel;

        public void Add(string line)
        {
            if (Is(line, OursMark) && _where == Where.Same)
            {
                Flush();
                _where = Where.Ours;
                _oursLabel ??= Label(line, OursMark);
            }
            else if (Is(line, BaseMark) && _where == Where.Ours)
            {
                _where = Where.Base;
            }
            else if (Is(line, SplitMark) && _where is Where.Ours or Where.Base)
            {
                _where = Where.Theirs;
            }
            else if (Is(line, SplitMark) && _where == Where.Theirs)
            {
                throw new InvalidOperationException(Ambiguous); // a second =======: which one git wrote can't be told
            }
            else if (Is(line, TheirsMark) && _where == Where.Theirs)
            {
                _parts.Add(new ConflictPart(null, _ours, _theirs));
                (_ours, _theirs, _where) = ([], [], Where.Same);
                _theirsLabel ??= Label(line, TheirsMark);
            }
            else
            {
                Keep(line);
            }
        }

        private void Keep(string line)
        {
            switch (_where)
            {
                case Where.Same: _same.Add(line); break;
                case Where.Ours: _ours.Add(line); break;
                case Where.Theirs: _theirs.Add(line); break;
                default: break; // the common ancestor's lines (diff3): not shown
            }
        }

        public (string, string, IReadOnlyList<ConflictPart>) Finish()
        {
            if (_where != Where.Same || _oursLabel is null || _theirsLabel is null)
            {
                throw new InvalidOperationException("The file has no conflict markers git wrote: there's nothing to settle here.");
            }
            Flush();
            return (_oursLabel, _theirsLabel, _parts);
        }

        private void Flush()
        {
            if (_same.Count > 0)
            {
                _parts.Add(new ConflictPart(_same));
                _same = [];
            }
        }

        /// <summary>A marker line: the marker alone, or followed by a space and its label.</summary>
        private static bool Is(string line, string mark) => line == mark || line.StartsWith(mark + " ", StringComparison.Ordinal);

        private static string Label(string line, string mark) => line.Length > mark.Length ? line[(mark.Length + 1)..].Trim() : "";
    }

    /// <summary>A short fingerprint of the file's bytes as they were read.</summary>
    private static string VersionOf(byte[] bytes) => Convert.ToHexString(SHA256.HashData(bytes));

    // ---- Settling and aborting ----

    /// <summary>
    /// Writes the file as the Git window has it now: its lines joined with the line ending it had, in its own
    /// encoding. With <paramref name="stage"/> (every conflict settled) it's staged, so git counts it resolved;
    /// without, it keeps the markers of what's left, and a file staged before is a conflict again (git checkout --merge,
    /// from what git recorded when it was staged). Refused when the file changed since it was read at
    /// <paramref name="version"/>. Returns the version written.
    /// </summary>
    public static GitResolved Resolve(string root, string? path, string? text, string? version, GitRunner git, bool stage = true)
    {
        var file = git.CheckPath(root, path);
        var current = git.ReadFile(root, file, LargestFile).Bytes ?? throw new InvalidOperationException(Changed);
        if (version is null || VersionOf(current) != version)
        {
            throw new InvalidOperationException(Changed);
        }
        var ending = Encoding.UTF8.GetString(current).Contains("\r\n", StringComparison.Ordinal) ? "\r\n" : "\n";
        var written = Blob.EncodeLike(current, (text ?? "").Replace("\r\n", "\n", StringComparison.Ordinal).Replace("\n", ending, StringComparison.Ordinal));
        if (!stage && !IsUnmerged(root, file, git))
        {
            git.Write(root, [GitCommands.Checkout, "--merge", GitCommands.Options.Paths, LiteralPath + file], ProcessRunner.DefaultTimeout);
        }
        git.WriteFile(root, file, written);
        if (stage)
        {
            git.Write(root, [GitCommands.Add, GitCommands.Options.Paths, LiteralPath + file], ProcessRunner.DefaultTimeout);
        }
        return new GitResolved(VersionOf(written), stage);
    }

    /// <summary>Whether git still has the file as a conflict (its sides in the index, not one staged version).</summary>
    private static bool IsUnmerged(string root, string file, GitRunner git) =>
        GitView.Text(git, root, GitCommands.ListFiles, "--unmerged", GitCommands.Options.Paths, LiteralPath + file).Trim().Length > 0;

    /// <summary>
    /// Abort: the branch and the files go back to before the merge (or rebase, cherry-pick, revert). What was settled
    /// so far is kept in local history first, when it can be.
    /// </summary>
    public static GitActionDone Abort(string root, GitRunner git)
    {
        var branch = GitView.Text(git, root, GitCommands.Branch, GitCommands.Options.ShowCurrent).Trim();
        var state = State(root, branch, git) ?? throw new InvalidOperationException("Nothing is being merged here.");
        var kept = GitSnapshots.Before(root, SnapshotReasons.BeforeDiscard, git);
        git.Write(root, [state.Kind, AbortOption], ProcessRunner.DefaultTimeout);
        return new GitActionDone(true, kept);
    }
}
