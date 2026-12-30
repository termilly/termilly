using System.Text.Json;
using System.Text.Json.Nodes;

namespace Termilly.Desktop.Messaging;

// Workspace layouts (.termilly.yml), the change preview, git (the sidebar's chips and the Git window) and agent
// worktrees.

internal static partial class FromPage
{
    internal sealed record GitViewSnapshot(string? RequestId = null, string? Remote = null, string? Root = null, string? Reason = null) : IPageMessage
    {
        public static string Type => "gitview:snapshot";
    }

    internal sealed record GitViewSnapshots(string? RequestId = null, string? Remote = null, string? Root = null) : IPageMessage
    {
        public static string Type => "gitview:snapshots";
    }

    internal sealed record GitViewSnapshotRestore(string? RequestId = null, string? Remote = null, string? Root = null, string? Id = null, IReadOnlyList<string>? Paths = null) : IPageMessage
    {
        public static string Type => "gitview:snapshotRestore";
    }

    internal sealed record GitViewBackups(string? RequestId = null, string? Remote = null, string? Root = null) : IPageMessage
    {
        public static string Type => "gitview:backups";
    }

    internal sealed record GitViewBackupRestore(string? RequestId = null, string? Remote = null, string? Root = null, string? Id = null) : IPageMessage
    {
        public static string Type => "gitview:backupRestore";
    }

    internal sealed record GitViewStageLines(string? RequestId = null, string? Remote = null, string? Root = null, string? Path = null, string? Side = null, string? Action = null, IReadOnlyList<int>? Removed = null, IReadOnlyList<int>? Added = null) : IPageMessage
    {
        public static string Type => "gitview:stageLines";
    }

    internal sealed record GitViewWorktrees(string? RequestId = null, string? Remote = null, string? Root = null) : IPageMessage
    {
        public static string Type => "gitview:worktrees";
    }

    internal sealed record GitViewWorktreeRemove(string? RequestId = null, string? Remote = null, string? Root = null, string? Path = null, bool Force = false) : IPageMessage
    {
        public static string Type => "gitview:worktreeRemove";
    }

    internal sealed record GitViewPruneCandidates(string? RequestId = null, string? Remote = null, string? Root = null) : IPageMessage
    {
        public static string Type => "gitview:pruneCandidates";
    }

    internal sealed record GitViewPruneBranches(string? RequestId = null, string? Remote = null, string? Root = null, IReadOnlyList<string>? Branches = null) : IPageMessage
    {
        public static string Type => "gitview:pruneBranches";
    }

    internal sealed record LayoutExport(string? Name = null, JsonElement Layout = default) : IPageMessage
    {
        public static string Type => "layout:export";
    }

    internal sealed record LayoutImport : IPageMessage
    {
        public static string Type => "layout:import";
    }

    /// <summary>Is there a .termilly.yml in the folder a workspace is about to open in?</summary>
    internal sealed record LayoutProbe(string? RequestId = null, string? Dir = null) : IPageMessage
    {
        public static string Type => "layout:probe";
    }

    internal sealed record ChangesList(string Id = "") : IPageMessage
    {
        public static string Type => "changes:list";
    }

    /// <summary>Forgets a terminal's changed file (<see cref="Path"/>), or all of them.</summary>
    internal sealed record ChangesClear(string Id = "", string? Path = null) : IPageMessage
    {
        public static string Type => "changes:clear";
    }

    /// <param name="Compare">What to compare with ("session", "last"); Settings' choice when null.</param>
    internal sealed record ChangesGet(string Id = "", string? RequestId = null, string? Path = null, string? Compare = null) : IPageMessage
    {
        public static string Type => "changes:get";
    }

    /// <summary>
    /// What changed in a file open in the preview since it was shown: the text shown (<see cref="Before"/>) against
    /// the text now (<see cref="After"/>).
    /// </summary>
    internal sealed record ChangesDiff(string? RequestId = null, string? Before = null, string? After = null) : IPageMessage
    {
        public static string Type => "changes:diff";
    }

    /// <summary>The files open in the preview's tabs, to hear when they change outside Termilly (all of them: an empty list stops).</summary>
    internal sealed record PreviewWatch(IReadOnlyList<string>? Paths = null) : IPageMessage
    {
        public static string Type => "preview:watch";
    }

    /// <summary>The Git window's search in a terminal's changed files: their paths and what's in them now.</summary>
    internal sealed record ChangesSearch(string Id = "", string? RequestId = null, string? Query = null) : IPageMessage
    {
        public static string Type => "changes:search";
    }

    /// <summary>Which file a path Ctrl+clicked in a terminal means.</summary>
    /// <param name="Remote">The terminal's files aren't on this machine (SSH, WSL, containers).</param>
    /// <param name="ByName">A file that isn't at that path is looked for by its name (NamedFiles.cs).</param>
    internal sealed record ChangesResolve(string Id = "", string? RequestId = null, string? Text = null, bool Remote = false,
        string? Cwd = null, string? WsCwd = null, bool ByName = false) : IPageMessage
    {
        public static string Type => "changes:resolve";
    }

    /// <summary>Project status for the sidebar (js/gitstatus.js): the repositories these folders are in.</summary>
    internal sealed record GitFolders(IReadOnlyList<string>? Folders = null, bool Force = false) : IPageMessage
    {
        public static string Type => "git:status";
    }

    /// <param name="Remote">The SSH terminal whose server the repository is on; null for this PC.</param>
    internal sealed record GitViewStatus(string? RequestId = null, string? Remote = null, string? Folder = null) : IPageMessage
    {
        public static string Type => "gitview:status";
    }

    /// <param name="Side">"staged", "unstaged", "untracked" or "commit" (with <paramref name="Hash"/>).</param>
    /// <param name="Since">For a commit: the change since this one, not since its parent.</param>
    internal sealed record GitViewDiff(string? RequestId = null, string? Remote = null, string? Root = null, string? Path = null,
        string? OldPath = null, string? Side = null, string? Hash = null, string? Since = null) : IPageMessage
    {
        public static string Type => "gitview:diff";
    }

    internal sealed record GitViewLog(string? RequestId = null, string? Remote = null, string? Root = null, int Skip = 0,
        int Limit = GitViewLog.DefaultLimit, string? Ref = null, bool All = false, string? Path = null) : IPageMessage
    {
        public const int DefaultLimit = 100;

        public static string Type => "gitview:log";
    }

    /// <param name="Since">The files changed since this commit, not since the parent.</param>
    internal sealed record GitViewCommit(string? RequestId = null, string? Remote = null, string? Root = null, string? Hash = null, string? Since = null) : IPageMessage
    {
        public static string Type => "gitview:commit";
    }

    /// <summary>The Git window's search (GitSearch.Search): changed files, commits, branches and tags.</summary>
    internal sealed record GitViewSearch(string? RequestId = null, string? Remote = null, string? Root = null, string? Query = null) : IPageMessage
    {
        public static string Type => "gitview:search";
    }

    /// <summary>The search's code in commits, one batch of history at a time (GitSearch.SearchCode).</summary>
    internal sealed record GitViewSearchCode(string? RequestId = null, string? Remote = null, string? Root = null, string? Query = null,
        int Batch = 0) : IPageMessage
    {
        public static string Type => "gitview:searchcode";
    }

    internal sealed record GitViewBranches(string? RequestId = null, string? Remote = null, string? Root = null) : IPageMessage
    {
        public static string Type => "gitview:branches";
    }

    /// <summary>The branches and GitHub page of a folder's repository (GitNames), for a chat's mentions of them.</summary>
    internal sealed record GitViewNames(string? RequestId = null, string? Folder = null) : IPageMessage
    {
        public static string Type => "gitview:names";
    }

    /// <summary>An action from the Git window's menus (GitView.Act).</summary>
    internal sealed record GitViewAct(string? RequestId = null, string? Remote = null, string? Root = null, string? Action = null,
        string? Path = null, string? Ref = null, bool HasCommits = true) : IPageMessage
    {
        public static string Type => "gitview:act";
    }

    internal sealed record GitViewPushInfo(string? RequestId = null, string? Remote = null, string? Root = null) : IPageMessage
    {
        public static string Type => "gitview:pushInfo";
    }

    internal sealed record GitViewPush(string? RequestId = null, string? Remote = null, string? Root = null) : IPageMessage
    {
        public static string Type => "gitview:push";
    }

    internal sealed record GitViewCommitCreate(string? RequestId = null, string? Remote = null, string? Root = null, string? Message = null, bool All = false) : IPageMessage
    {
        public static string Type => "gitview:commitCreate";
    }

    internal sealed record GitViewUndoCommit(string? RequestId = null, string? Remote = null, string? Root = null) : IPageMessage
    {
        public static string Type => "gitview:undoCommit";
    }

    /// <summary>A conflicted file, read as its parts (GitConflicts.Read).</summary>
    internal sealed record GitViewConflict(string? RequestId = null, string? Remote = null, string? Root = null, string? Path = null) : IPageMessage
    {
        public static string Type => "gitview:conflict";
    }

    /// <summary>A conflicted file as settled so far: its whole text, written (and staged once every conflict is settled) while it's still the version that was read.</summary>
    internal sealed record GitViewResolve(string? RequestId = null, string? Remote = null, string? Root = null, string? Path = null,
        string? Text = null, string? Version = null, bool Stage = true) : IPageMessage
    {
        public static string Type => "gitview:resolve";
    }

    /// <summary>Abort the merge (or rebase, cherry-pick, revert) under way.</summary>
    internal sealed record GitViewMergeAbort(string? RequestId = null, string? Remote = null, string? Root = null) : IPageMessage
    {
        public static string Type => "gitview:mergeAbort";
    }

    /// <summary>ChangesFrom: the folder whose uncommitted files come along; none when they stay.</summary>
    internal sealed record WorktreeCreate(string? RequestId = null, string? Folder = null, string? Branch = null, string? Base = null, string? ChangesFrom = null) : IPageMessage
    {
        public static string Type => "worktree:create";
    }

    /// <summary>Into: the branch it is held against, when not the one the repository's folder is on.</summary>
    internal sealed record WorktreeStatus(string? RequestId = null, string? Repo = null, string? Path = null, string? Branch = null, string? Into = null) : IPageMessage
    {
        public static string Type => "worktree:status";
    }

    internal sealed record WorktreeRemove(string? RequestId = null, string? Repo = null, string? Path = null, string? Branch = null,
        bool DeleteBranch = false, bool Force = false, bool BranchMerged = false) : IPageMessage
    {
        public static string Type => "worktree:remove";
    }

    /// <summary>What an agent's worktree holds, for its done card (WorktreeWork.cs).</summary>
    internal sealed record WorktreeWork(string? RequestId = null, string? Repo = null, string? Path = null, string? Branch = null, string? Into = null, string? Since = null, bool? Ignored = null) : IPageMessage
    {
        public static string Type => "worktree:work";
    }

    /// <summary>The agent's commits on Branch that Into hasn't, newest first: the pull request dialog's list.</summary>
    internal sealed record WorktreeCommits(string? RequestId = null, string? Repo = null, string? Branch = null, string? Into = null) : IPageMessage
    {
        public static string Type => "worktree:commits";
    }

    /// <summary>Branch brought up to origin's, after its pull request was merged on GitHub.</summary>
    internal sealed record WorktreePullBase(string? RequestId = null, string? Repo = null, string? Branch = null) : IPageMessage
    {
        public static string Type => "worktree:pullBase";
    }

    /// <summary>Only the agent's commits on Branch since From, up to Head (the one the dialog showed), put onto origin's Onto and pushed as Branch.</summary>
    internal sealed record WorktreePushOnto(string? RequestId = null, string? Repo = null, string? Branch = null, string? From = null, string? Onto = null, string? Head = null) : IPageMessage
    {
        public static string Type => "worktree:pushOnto";
    }

    /// <summary>
    /// Merges a worktree's branch (its folder Path) into the local branch Into, as Kind says (SettingValues.MergeKind);
    /// Message names a squashed commit. Stash: uncommitted changes in its way are stashed for it and put back after;
    /// Commit: they are committed first, with this message.
    /// </summary>
    internal sealed record WorktreeMerge(string? RequestId = null, string? Repo = null, string? Path = null, string? Branch = null, string? Into = null,
        string? Kind = null, string? Message = null, bool? Stash = null, string? Commit = null) : IPageMessage
    {
        public static string Type => "worktree:merge";
    }

    /// <summary>
    /// Update the branch: the base Into merged into the worktree's branch in its folder Path, unless it conflicts;
    /// KeepConflicts leaves a conflicting merge in the folder for the Git window.
    /// </summary>
    internal sealed record WorktreeUpdate(string? RequestId = null, string? Path = null, string? Into = null, bool? KeepConflicts = null) : IPageMessage
    {
        public static string Type => "worktree:update";
    }

    /// <summary>Takes a merge out again, while nothing came after it: Into goes back to Before (null: the merge commit's first parent).</summary>
    internal sealed record WorktreeUndoMerge(string? RequestId = null, string? Repo = null, string? Commit = null, string? Into = null, string? Before = null) : IPageMessage
    {
        public static string Type => "worktree:undoMerge";
    }

    /// <summary>Names a worktree's branch after its first prompt (it starts with a placeholder's).</summary>
    internal sealed record WorktreeRename(string? RequestId = null, string? Repo = null, string? Branch = null, string? To = null) : IPageMessage
    {
        public static string Type => "worktree:rename";
    }

    /// <summary>The branches of the repository at an address, for a workspace that will clone it (RepoClone.cs).</summary>
    internal sealed record RepoBranches(string? RequestId = null, string? Url = null) : IPageMessage
    {
        public static string Type => "repo:branches";
    }

    /// <summary>What a folder is to git: whether a repository, and its branches.</summary>
    internal sealed record RepoFolder(string? RequestId = null, string? Folder = null) : IPageMessage
    {
        public static string Type => "repo:folder";
    }

    /// <summary>Clones a repository into a folder, all of its history or the last Depth commits; answered when it ends.</summary>
    internal sealed record RepoClone(string? RequestId = null, string? Url = null, string? Into = null, int? Depth = null) : IPageMessage
    {
        public static string Type => "repo:clone";
    }

    /// <summary>Ends the clone into a folder: its RepoClone is answered as stopped.</summary>
    internal sealed record RepoCloneStop(string? Into = null) : IPageMessage
    {
        public static string Type => "repo:cloneStop";
    }

    /// <summary>Runs a repository's set-up command in a new worktree (WorktreeSetup.cs); answered when it ends.</summary>
    internal sealed record WorktreeSetup(string? RequestId = null, string? Path = null, string? Command = null) : IPageMessage
    {
        public static string Type => "worktree:setup";
    }

    /// <summary>Ends the set-up command running in a worktree: its WorktreeSetup is answered as stopped.</summary>
    internal sealed record WorktreeSetupStop(string? Path = null) : IPageMessage
    {
        public static string Type => "worktree:setupStop";
    }
}

internal static partial class ToPage
{
    /// <summary>An imported layout file ("Import a workspace layout").</summary>
    internal sealed record ImportedLayout(string? RequestId, JsonObject? Layout, IReadOnlyList<string> Warnings, string Path) : IHostMessage
    {
        public static string Type => "layout";
    }

    /// <summary>The .termilly.yml found in a folder; <see cref="Path"/> is null and the layout too when there's none.</summary>
    internal sealed record LayoutFound(string? RequestId, JsonObject? Layout, IReadOnlyList<string> Warnings, string Path) : IHostMessage
    {
        public static string Type => "layout:found";
    }

    internal sealed record NoLayoutFound(string? RequestId) : IHostMessage
    {
        public static string Type => "layout:found";

        public JsonObject? Layout { get; }
    }

    internal sealed record LayoutExported(string Path) : IHostMessage
    {
        public static string Type => "layout:exported";
    }

    internal sealed record LayoutError(string Message) : IHostMessage
    {
        public static string Type => "layout:error";
    }

    internal sealed record ChangesList(string Id, object Files) : IHostMessage
    {
        public static string Type => "changes:list";
    }

    internal sealed record ChangeContent(string? RequestId, ChangeView? View, string? Error) : IHostMessage
    {
        public static string Type => "changes:content";
    }

    /// <summary>A diff of two texts (ChangesDiff): its runs as [kind, count], as <see cref="ChangeView.Ops"/>.</summary>
    internal sealed record ChangesDiffed(string? RequestId, IReadOnlyList<int[]> Ops, int Added, int Removed) : IHostMessage
    {
        public static string Type => "changes:diffed";
    }

    /// <summary>Where a path in a terminal leads; <see cref="Folder"/>: it's a folder, not a file.</summary>
    /// <summary>A file open in the preview changed, was deleted (Exists false) or came back; Path as the page sent it.</summary>
    internal sealed record PreviewFileChanged(string Path, bool Exists) : IHostMessage
    {
        public static string Type => "preview:fileChanged";
    }

    internal sealed record ChangeResolved(string? RequestId, string? Path, int? Line, string? Error, bool Folder = false) : IHostMessage
    {
        public static string Type => "changes:resolved";
    }

    internal sealed record ChangesFound(string? RequestId, IReadOnlyList<ChangeHit> Hits, string? Error) : IHostMessage
    {
        public static string Type => "changes:found";
    }

    internal sealed record GitStates(IReadOnlyList<GitFolderState> States) : IHostMessage
    {
        public static string Type => "git:status";
    }

    /// <summary>A Git window request's answer: its data, or git's error.</summary>
    internal sealed record GitViewResult(string? RequestId, object? Data, string? Error) : IHostMessage
    {
        public static string Type => "gitview:result";
    }

    internal sealed record WorktreeCreated(string? RequestId, string Repo, string Path, string Branch, object Copied) : IHostMessage
    {
        public static string Type => "worktree:reply";

        public bool Ok { get; } = true;
    }

    internal sealed record WorktreeState(string? RequestId, object Status) : IHostMessage
    {
        public static string Type => "worktree:reply";

        public bool Ok { get; } = true;
    }

    internal sealed record WorktreeDone(string? RequestId) : IHostMessage
    {
        public static string Type => "worktree:reply";

        public bool Ok { get; } = true;
    }

    /// <summary>The branch was brought up to date (Updated), or wasn't, as it would conflict: the agent is asked then.</summary>
    internal sealed record WorktreeUpdated(string? RequestId, bool Updated) : IHostMessage
    {
        public static string Type => "worktree:reply";

        public bool Ok { get; } = true;
    }

    /// <summary>The agent's commits, newest first.</summary>
    internal sealed record WorktreeCommitList(string? RequestId, IReadOnlyList<WorkCommit> Commits, int Total) : IHostMessage
    {
        public static string Type => "worktree:reply";

        public bool Ok { get; } = true;
    }

    /// <summary>What a worktree's branch holds.</summary>
    internal sealed record WorktreeWorkInfo(string? RequestId, object Work) : IHostMessage
    {
        public static string Type => "worktree:reply";

        public bool Ok { get; } = true;
    }

    /// <summary>A branch merged: where the branch is now and was before, where it went, how many commits it brought, and how (MergePlaces).</summary>
    internal sealed record WorktreeMerged(string? RequestId, string Commit, string Base, int Commits, string Before, string Place, string Head) : IHostMessage
    {
        public static string Type => "worktree:reply";

        public bool Ok { get; } = true;
    }

    /// <summary>How a worktree's set-up command ended.</summary>
    internal sealed record WorktreeSetupDone(string? RequestId, int ExitCode, string Output, bool Stopped) : IHostMessage
    {
        public static string Type => "worktree:reply";

        public bool Ok { get; } = true;
    }

    /// <summary>
    /// Why it couldn't be done. InTheWay: the files a merge was refused over, changed in the repository's folder and not
    /// committed; CanStash: they may be stashed for it.
    /// </summary>
    internal sealed record WorktreeFailed(string? RequestId, string Message, IReadOnlyList<string>? InTheWay = null, bool CanStash = false) : IHostMessage
    {
        public static string Type => "worktree:reply";

        public bool Ok { get; }
    }

    /// <summary>A worktree's branch got its name.</summary>
    internal sealed record WorktreeRenamed(string? RequestId, string Name) : IHostMessage
    {
        public static string Type => "worktree:reply";

        public bool Ok { get; } = true;
    }

    /// <summary>A repository's branches, by its address: the one it checks out by itself, and all of them.</summary>
    internal sealed record RepoBranchList(string? RequestId, string? Default, IReadOnlyList<string> Branches) : IHostMessage
    {
        public static string Type => "repo:reply";

        public bool Ok { get; } = true;
    }

    /// <summary>What a folder is to git; Home is the user's folder, where a first clone goes; Taken: it has files, so nothing can be cloned into it.</summary>
    internal sealed record RepoFolderInfo(string? RequestId, bool IsRepo, string? Current, IReadOnlyList<string> Branches, string Home, bool Taken) : IHostMessage
    {
        public static string Type => "repo:reply";

        public bool Ok { get; } = true;
    }

    /// <summary>A line of git's progress for the clone into a folder (Into, as the page asked for it).</summary>
    internal sealed record RepoCloneProgress(string Into, string Line) : IHostMessage
    {
        public static string Type => "repo:cloneProgress";
    }

    /// <summary>A repository was cloned into Path.</summary>
    internal sealed record RepoCloned(string? RequestId, string Path) : IHostMessage
    {
        public static string Type => "repo:reply";

        public bool Ok { get; } = true;
    }

    /// <summary>It couldn't be done; Stopped when the user ended the clone.</summary>
    internal sealed record RepoFailed(string? RequestId, string Message, bool Stopped = false) : IHostMessage
    {
        public static string Type => "repo:reply";

        public bool Ok { get; }
    }
}
