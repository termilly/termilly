using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>
/// The done card's Commit and merge: the user's uncommitted changes in a merge's way, committed in the repository's
/// folder before it. Only those files; what else is changed or staged there stays as it is.
/// </summary>
internal static class CommitFirst
{
    private const string Commit = "commit";
    private const string OnlyThese = "--only";
    private const string MessageOption = "-m";
    /// <summary>A path is a name, never a pattern: "[id].tsx" is one file.</summary>
    private const string LiteralPath = ":(literal)";

    /// <summary>Commits them as <paramref name="message"/>. False when there was nothing to commit, or the folder isn't on <paramref name="into"/>.</summary>
    public static bool Make(LocalGit git, string repo, string into, string branch, string message)
    {
        if (git.Result(repo, GitCommands.SymbolicRef, GitCommands.Options.Quiet, GitCommands.Head).Text.Trim() != WorktreeWork.Heads(into))
        {
            return false;
        }
        var files = WorktreeWork.ChangedInTheWay(git, repo, into, branch);
        if (files.Count == 0)
        {
            return false;
        }
        git.Text(repo, [Commit, GitCommands.Options.Quiet, MessageOption, message, OnlyThese, GitCommands.Options.Paths, .. files.Select(f => LiteralPath + f)]);
        return true;
    }
}
