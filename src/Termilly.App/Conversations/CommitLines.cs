using System.Globalization;
using System.IO;
using Termilly.Desktop.Services;
using Termilly.Desktop.Teams;

namespace Termilly.Desktop.Conversations;

/// <summary>A commit an agent made. Its id and files are null when git doesn't have it (any more).</summary>
internal sealed record CommitMade(string Text, long? At, string? Hash = null, IReadOnlyList<TaskFile>? Files = null);

/// <summary>What the commits read from a conversation changed.</summary>
internal interface ICommitLines
{
    /// <summary>The same commits, in the same order, with what git has of them in the repository of <paramref name="repo"/>.</summary>
    IReadOnlyList<CommitMade> Of(string? repo, IReadOnlyList<ConversationStep> commits);
}

/// <summary>
/// Finds them in git by their message and when they were made: a conversation has no commit ids, as most agents commit
/// quietly. Only the branches are looked at, so one whose branch is gone without a merge has no lines.
/// </summary>
internal sealed class CommitLines(LocalGit git) : ICommitLines
{
    private const string Branches = "--branches";
    private const string Remotes = "--remotes";
    private const string SinceOption = "--since=";
    private const string NumStat = "--numstat";
    private const string PlainPaths = "core.quotepath=off";
    private const string ListFormat = "--format=%H%x00%at%x00%s";
    private const int ListParts = 3;
    /// <summary>A mark no path or number holds, before each commit's id.</summary>
    private const char Mark = '\u0001';
    private const string LinesFormat = "--format=%x01%H";
    /// <summary>A command can wait this long for the user's OK, or run its checks first, before it commits.</summary>
    private static readonly TimeSpan LongestCommand = TimeSpan.FromDays(1);

    private sealed record Listed(string Hash, long Second, string Subject);

    public IReadOnlyList<CommitMade> Of(string? repo, IReadOnlyList<ConversationStep> commits)
    {
        var plain = commits.Select(c => new CommitMade(c.Text, c.At)).ToArray();
        if (string.IsNullOrEmpty(repo) || !Directory.Exists(repo) || commits.Min(c => c.At) is not { } first)
        {
            return plain;
        }
        try
        {
            var hashes = Match(commits, List(repo, first));
            var files = Files(repo, [.. hashes.OfType<string>()]);
            return [.. plain.Zip(hashes, (c, hash) => hash is null ? c : c with { Hash = hash, Files = files.GetValueOrDefault(hash, []) })];
        }
        catch (IOException)
        {
            // Not a repository, or no git here: the commits are still listed.
            return plain;
        }
    }

    private static long SecondOf(long ms) => DateTimeOffset.FromUnixTimeMilliseconds(ms).ToUnixTimeSeconds();

    private List<Listed> List(string repo, long first)
    {
        var since = DateTimeOffset.FromUnixTimeMilliseconds(first).UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture);
        return [.. git.Text(repo, GitCommands.Log, Branches, Remotes, GitCommands.Head, SinceOption + since, ListFormat)
            .Split('\n').Select(l => l.TrimEnd('\r').Split('\0', ListParts)).Where(p => p.Length == ListParts)
            .Select(p => new Listed(p[0], long.Parse(p[1], CultureInfo.InvariantCulture), p[^1]))
            .OrderBy(c => c.Second)];
    }

    /// <summary>Each commit's id: the first one with its message made after its command began, each taken once.</summary>
    private static List<string?> Match(IReadOnlyList<ConversationStep> commits, List<Listed> listed)
    {
        var hashes = new List<string?>();
        foreach (var commit in commits)
        {
            var from = commit.At is { } at ? SecondOf(at) : long.MaxValue;
            var made = listed.Find(c => c.Subject == commit.Text && c.Second >= from && c.Second - from <= LongestCommand.TotalSeconds);
            hashes.Add(made?.Hash);
            if (made is not null)
            {
                // A copy on another branch (a rebase) is the same commit.
                listed.RemoveAll(c => c.Subject == made.Subject && c.Second == made.Second);
            }
        }
        return hashes;
    }

    private Dictionary<string, IReadOnlyList<TaskFile>> Files(string repo, string[] hashes)
    {
        if (hashes.Length == 0)
        {
            return [];
        }
        return git.Text(repo, [GitCommands.ConfigOption, PlainPaths, GitCommands.Show, NumStat, LinesFormat, .. hashes])
            .Split(Mark, StringSplitOptions.RemoveEmptyEntries).Select(part => part.Split('\n', 2))
            .ToDictionary(part => part[0].Trim(), part => part.Length > 1 ? ChangeCount.FilesOf(part[1]) : []);
    }
}
