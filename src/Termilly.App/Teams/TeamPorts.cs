namespace Termilly.Desktop.Teams;

// What the team engine reaches the outside world through, so it's tested without terminals, git or agents.

/// <summary>A member's terminal to open: the page opens it in the run's workspace and answers with its pane.</summary>
/// <param name="Resume">The agent session to resume instead of starting a new one (after Close for now, or sleep).</param>
/// <param name="ReadOnly">The Reviewer: its agent may read but not change files.</param>
/// <param name="Launch">Which opening this is; the pane comes back with it.</param>
/// <param name="AllowEverything">Its agent runs every command without asking (the run's Allow everything; never the Reviewer).</param>
/// <param name="AllowEdits">Its agent changes files without asking.</param>
/// <param name="Effort">How hard its model thinks; empty: its own.</param>
internal sealed record MemberLaunch(
    string Run, string Member, string Name, string Agent, string Model, bool ReadOnly, string Folder, string Prompt, string? Resume, bool Shown, string Launch,
    bool AllowEverything = false, bool AllowEdits = false, string Effort = "");

/// <summary>The members' terminals, which the page owns.</summary>
internal interface ITeamTerminals
{
    /// <summary>Opens one; its pane comes back later (TeamEngine.MemberOpened).</summary>
    void Open(MemberLaunch launch);
    /// <summary>Types a line into an agent's terminal and presses Enter, as a paste.</summary>
    void Type(string pane, string text);
    void Close(string pane);
}

/// <summary>
/// The commands members' agents run in the background: an agent whose turn ends while one runs is woken when it ends,
/// so it hasn't stopped.
/// </summary>
internal interface ITeamBackgroundWork
{
    /// <summary>
    /// Whether the agent in this terminal has a background command running: only its own session's, when given (a
    /// nested agent's don't wake it).
    /// </summary>
    bool Runs(string pane, string? session);
}

/// <summary>What a landing did: merged and checked, or why not.</summary>
/// <param name="Stuck">A failed landing couldn't be undone: the team branch needs you before anything else lands.</param>
/// <param name="Changes">What it changed on the team branch, when it went in.</param>
/// <param name="Merge">The merge it made, to undo; none when the team branch had it all already.</param>
/// <param name="CheckFailed">It merged, and the check failed on it.</param>
/// <param name="ForItsMember">Only its member can put it right (files outside its limit): back to it, with Auto accept too.</param>
internal sealed record LandOutcome(bool Ok, string Why, string? Commit = null, bool Stuck = false, ChangeCount? Changes = null, TaskMerge? Merge = null, bool ForItsMember = false, bool CheckFailed = false);

/// <summary>A merge into your branch: which branch, where it was before, and the merge commit.</summary>
internal sealed record MergeResult(string Branch, string Before, string Commit);

internal sealed record PullRequestMade(int Number, string Url);

/// <summary>Your branch merged into the team branch: where the team branch was, and whether git stopped on conflicts.</summary>
internal sealed record TeamMergeStarted(string Before, bool Conflicts);

/// <summary>
/// The git (and GitHub) Finish the run needs. Each throws TeamRuleException, IOException or a process error with
/// what went wrong.
/// </summary>
internal interface ITeamFinish
{
    /// <summary>What <paramref name="to"/> changed since it left <paramref name="from"/>.</summary>
    ChangeCount Changes(string folder, string from, string to);
    /// <summary>Whether the team branch merges into your branch, checked out in your folder, without conflicts.</summary>
    MergeCheck CanMerge(string repo, string baseBranch, string teamBranch);
    /// <summary>Merges the team branch into your branch in your folder (a merge commit). Nothing is pushed.</summary>
    MergeResult Merge(string repo, string baseBranch, string teamBranch, string message);
    /// <summary>Puts your branch back as it was before the merge, while it's checked out, still at the merge and not pushed.</summary>
    void UndoMerge(string repo, MergeResult merge);
    /// <summary>
    /// Merges your branch into the team branch in the team's folder (the team branch checked out there, nothing changed, no merge under way), so
    /// their conflicts are settled there; git stops on them, and the Git window settles them.
    /// </summary>
    TeamMergeStarted StartMerge(string landing, string baseBranch, string teamBranch, string message);
    /// <summary>The merge commit of your branch into the team branch, once it's committed on top of <paramref name="before"/>; else null.</summary>
    string? MergeCommitted(string landing, string before, string baseBranch);
    /// <summary>Puts the team branch back to before the merge commit, while it's still at it.</summary>
    void UndoMergeCommit(string landing, string before, string commit);
    /// <summary>Whether a worktree has changes that aren't committed (removing it would lose them).</summary>
    bool HasChanges(string folder);
    /// <summary>Writes a file into a worktree (path from its top, with /) and commits it there. A file already at that path stays: it goes beside it as "name-2" (and on). Returns the path it went to.</summary>
    string SaveFile(string worktree, string path, string text, string message);
    /// <summary>Pushes the branch the worktree has checked out and opens a pull request from it into <paramref name="baseBranch"/>.</summary>
    PullRequestMade PullRequest(string worktree, string baseBranch, string title, string body);
}

/// <summary>The git a run needs: its team branch, a worktree per task, and landing into the team branch.</summary>
internal interface ITeamGit
{
    /// <summary>The branch a folder has checked out, or null when it isn't a repository.</summary>
    string? CurrentBranch(string folder);
    /// <summary>Makes the team branch from the base and its landing worktree; returns that worktree's folder.</summary>
    string StartTeamBranch(string repo, string teamBranch, string baseBranch);
    /// <summary>A worktree on a new branch from the team branch, for one task; returns its folder.</summary>
    string AddTaskWorktree(string repo, string branch, string teamBranch);
    /// <summary>A worktree on a task's branch made before, when its folder is gone (accepted, then undone); returns its folder.</summary>
    string ReopenTaskWorktree(string repo, string branch);
    /// <summary>Whether a commit has another in its history; false when git can't say (one of them is gone).</summary>
    bool HasCommit(string folder, string commit, string older);
    /// <summary>What a commit has that the team branch hasn't: since it left it, how many commits and which files.</summary>
    TaskWork WorkOf(string landingFolder, string teamBranch, string commit);
    /// <summary>
    /// Every path a task's commit would change in the team branch (all its commits since the two last met): added,
    /// changed and deleted, a renamed file under both names. Throws when git can't say.
    /// </summary>
    IReadOnlyList<string> ChangedPaths(string folder, string teamBranch, string commit);
    /// <summary>The full id of a commit hash given in a task's worktree, when it's on the task's branch; else null.</summary>
    string? CommitOnBranch(string folder, string branch, string given);
    /// <summary>Removes a landed task's worktree (and keeps its branch).</summary>
    void RemoveWorktree(string repo, string folder);
    /// <summary>
    /// Deletes a folder its worktree left behind, only when it is empty and no worktree any more; else it stays. True when
    /// such a folder is still there (in use): worth trying again.
    /// </summary>
    bool RemoveLeftover(string folder);
    /// <summary>
    /// Deletes a branch once everything on it is in <paramref name="into"/>, and only at the tip that was checked; returns
    /// that tip, or null when it stays (work not merged, checked out, moved meanwhile, or gone).
    /// </summary>
    string? DeleteMergedBranch(string repo, string branch, string into);
    /// <summary>Makes a branch at a commit (a deleted one, back where it was).</summary>
    void MakeBranch(string repo, string branch, string at);
    /// <summary>Deletes the team branch when nothing was committed on it since the base (Abort); else it stays.</summary>
    void DropBranchIfEmpty(string repo, string branch, string baseBranch);
    /// <summary>A worktree holding only what git checked out: nothing changed, untracked or ignored (Abort removes only such).</summary>
    bool IsUntouched(string folder);
    /// <summary>Merges a task's reviewed commit into the team branch in the landing worktree, then runs the check there.</summary>
    Task<LandOutcome> LandAsync(string landingFolder, string commit, string message, string check);
    /// <summary>Runs the check in a folder: null when it passed, else what it said.</summary>
    Task<string?> CheckAsync(string folder, string check);
    /// <summary>The same before any task, its output in lines for you to read; <paramref name="stop"/> ends it with its run.</summary>
    Task<string?> CheckStartAsync(string folder, string check, CancellationToken stop);
}

/// <summary>What the page shows of teams: runs as they change, and what needs you (notification center, phone).</summary>
internal interface ITeamView
{
    void RunChanged(TeamRun run);
    /// <param name="again">You were told before and haven't answered: it goes to the desktop and the phone whatever is in front.</param>
    void NeedsYou(TeamRun run, InboxItem item, bool again = false);
    /// <summary>A member's terminal has waited for your answer (a permission prompt) for a while: you're told again.</summary>
    void StillAsks(string pane);
}
