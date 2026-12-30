using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Platform;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>The change preview (Changes.cs, js/preview.js): the files Claude changed in each terminal, each one's change, and which file a clicked path means.</summary>
internal sealed class ChangesHandler : IMessageHandler
{
    private readonly PageChannel _page;
    private readonly ISettingsStore _settings;
    private readonly ChangeStore _changes;
    private readonly ChangePreview _preview;
    private readonly NamedFiles _named;

    public ChangesHandler(PageChannel page, ISettingsStore settings, ChangeStore changes, ChangePreview preview, NamedFiles named, TerminalSessions terminals)
    {
        (_page, _settings, _changes, _preview, _named) = (page, settings, changes, preview, named);
        // Line counts take a diff: worked out off the hook's thread, so the agent never waits on them.
        changes.Changed += id => Task.Run(() => PostList(id));
        // A restarted terminal starts a new list; a closed one's goes.
        terminals.Restarting += changes.Forget;
        terminals.Closed += changes.Forget;
        settings.Saved += change =>
        {
            if (change.Previous.Changes.Enabled && !change.Current.Changes.Enabled)
            {
                changes.Clear();
            }
        };
    }

    public void Register(MessageRouter router)
    {
        router.On<FromPage.ChangesList>(m => Task.Run(() => PostList(m.Id)));
        router.On<FromPage.ChangesClear>(m => _changes.Clear(m.Id, m.Path));
        router.On<FromPage.ChangesGet>(m => Task.Run(() => Get(m.Id, m.RequestId, m.Path, m.Compare)));
        router.On<FromPage.ChangesDiff>(m => Task.Run(() => Diff(m)));
        router.On<FromPage.ChangesResolve>(m => Task.Run(() => Resolve(m)));
        router.On<FromPage.ChangesSearch>(m => Task.Run(() => Search(m)));
    }

    private void PostList(string id) => _page.Post(new ToPage.ChangesList(id, _preview.List(id)));

    /// <summary>A file's change for the preview: both texts and the diff (disk and git work, so off the UI thread).</summary>
    private void Get(string id, string? requestId, string? path, string? compare)
    {
        ChangeView? view = null;
        string? error;
        try
        {
            var settings = _settings.Current;
            view = string.IsNullOrWhiteSpace(path) ? null : _preview.Get(id, path, compare ?? settings.Changes.Compare, settings);
            error = view is null ? "No file to preview." : null;
        }
        catch (Exception e) when (Storage.IsFileError(e) || e is ArgumentException)
        {
            error = e.Message;
        }
        _page.Post(new ToPage.ChangeContent(requestId, view, error));
    }

    /// <summary>What changed in a file the preview shows since it was shown (a big file's diff, so off the UI thread).</summary>
    private void Diff(FromPage.ChangesDiff m)
    {
        var diff = LineDiff.Diff(m.Before ?? "", m.After ?? "");
        _page.Post(new ToPage.ChangesDiffed(m.RequestId, diff.Runs.Select(r => new[] { r.Kind, r.Count }).ToList(), diff.Added, diff.Removed));
    }

    /// <summary>
    /// Which file or folder a path in a terminal means (for its link, when it's Ctrl+clicked, and search's Files). Always
    /// answered: text that can't be a path (characters a path can't have) is no path, not a question left open.
    /// </summary>
    private void Resolve(FromPage.ChangesResolve m)
    {
        ResolvedPath resolved;
        try
        {
            resolved = string.IsNullOrWhiteSpace(m.Text) ? ResolvedPath.NotAPath : _preview.Resolve(m.Id, m.Text, m.Remote, m.Cwd, m.WsCwd);
            if (resolved.Path is null && m is { ByName: true, Remote: false, Text: { } text })
            {
                resolved = _named.Find(text, m.Cwd, m.WsCwd) ?? resolved;
            }
        }
        catch (Exception e) when (e is ArgumentException or NotSupportedException or IOException or UnauthorizedAccessException)
        {
            resolved = ResolvedPath.NotAPath;
        }
        var (path, line, error, folder) = resolved;
        _page.Post(new ToPage.ChangeResolved(m.RequestId, path, line, error, folder));
    }

    /// <summary>The terminal's changed files with the text in their path or lines (disk work, so off the UI thread).</summary>
    private void Search(FromPage.ChangesSearch m)
    {
        IReadOnlyList<ChangeHit> hits = [];
        string? error = null;
        try
        {
            hits = _preview.Search(m.Id, m.Query ?? "", _settings.Current);
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            error = e.Message;
        }
        _page.Post(new ToPage.ChangesFound(m.RequestId, hits, error));
    }
}

/// <summary>
/// git: the sidebar's project status (js/gitstatus.js), and the Git window (GitView.cs, js/gitwindow.js): a
/// repository's working tree, a file's diff, its history, one commit, its branches, and its menus' actions, on this PC
/// or on the server an SSH terminal is connected to.
/// </summary>
internal sealed class GitHandler(
    PageChannel page, ISettingsStore settings, TerminalSessions terminals, GitStatus gitStatus, LocalGitRunner localGit, IProcessRunner runner) : IMessageHandler
{
    private const int BytesPerKb = 1024;

    public void Register(MessageRouter router)
    {
        router.On<FromPage.GitFolders>(m => RefreshStates(m.Folders ?? [], m.Force));
        router.On<FromPage.GitViewStatus>(m => Answer(m.RequestId, m.Remote, action: false,
            git => GitView.Status(m.Folder ?? throw new ArgumentException("Not in a git repository."), git)));
        router.On<FromPage.GitViewDiff>(m =>
        {
            var maxBytes = settings.Current.Changes.MaxFileKb * (long)BytesPerKb;
            Answer(m.RequestId, m.Remote, action: false,
                git => GitView.Diff(git.CheckRoot(m.Root), new GitDiffTarget(m.Path ?? "", m.OldPath, m.Side ?? "", m.Hash, m.Since), maxBytes, git));
        });
        router.On<FromPage.GitViewLog>(m => Answer(m.RequestId, m.Remote, action: false,
            git => GitView.Log(git.CheckRoot(m.Root), m.Skip, m.Limit, m.Ref, git, m.All, m.Path)));
        router.On<FromPage.GitViewCommit>(m => Answer(m.RequestId, m.Remote, action: false,
            git => GitView.Commit(git.CheckRoot(m.Root), m.Hash ?? "", git, m.Since)));
        router.On<FromPage.GitViewSearch>(m => Answer(m.RequestId, m.Remote, action: false,
            git => GitSearch.Search(git.CheckRoot(m.Root), m.Query, git)));
        router.On<FromPage.GitViewSearchCode>(m => Answer(m.RequestId, m.Remote, action: false,
            git => GitSearch.SearchCode(git.CheckRoot(m.Root), m.Query, m.Batch, git)));
        router.On<FromPage.GitViewBranches>(m => Answer(m.RequestId, m.Remote, action: false,
            git => GitView.Branches(git.CheckRoot(m.Root), git)));
        router.On<FromPage.GitViewNames>(m => Answer(m.RequestId, server: null, action: false, git => GitNames.Of(m.Folder, git)));
        RegisterWrites(router);
        RegisterSafety(router);
        router.On<FromPage.GitViewAct>(m => Answer(m.RequestId, m.Remote, action: true, git =>
        {
            var kept = GitView.Act(git.CheckRoot(m.Root), m.Action ?? "", m.Path, m.Ref, m.HasCommits, git);
            return new GitActionDone(Ok: true, Kept: kept);
        }));
    }

    private void RegisterSafety(MessageRouter router)
    {
        router.On<FromPage.GitViewSnapshot>(m => Answer(m.RequestId, m.Remote, true,
            // Asked for with a terminal's folder too (an agent starting, the timer), which may be inside the repository.
            git => GitSnapshots.Take(git.CheckRoot(git.RootOf(m.Root) ?? m.Root), m.Reason ?? "", git)));
        router.On<FromPage.GitViewSnapshots>(m => Answer(m.RequestId, m.Remote, true,
            git => GitSnapshots.List(git.CheckRoot(m.Root), git, removed: true)));
        router.On<FromPage.GitViewSnapshotRestore>(m => Answer(m.RequestId, m.Remote, true,
            git => GitSnapshots.Restore(git.CheckRoot(m.Root), m.Id, m.Paths, git)));
        router.On<FromPage.GitViewBackups>(m => Answer(m.RequestId, m.Remote, true,
            git => GitBackups.List(git.CheckRoot(m.Root), git)));
        router.On<FromPage.GitViewBackupRestore>(m => Answer(m.RequestId, m.Remote, true,
            git => GitBackups.Restore(git.CheckRoot(m.Root), m.Id, git)));
        router.On<FromPage.GitViewStageLines>(m => Answer(m.RequestId, m.Remote, true,
            git => GitStageLines.Apply(git.CheckRoot(m.Root), m.Path, m.Side, m.Action, m.Removed, m.Added, git)));
        router.On<FromPage.GitViewWorktrees>(m => Answer(m.RequestId, m.Remote, true,
            git => GitCleanup.Worktrees(git.CheckRoot(m.Root), git)));
        router.On<FromPage.GitViewWorktreeRemove>(m => Answer(m.RequestId, m.Remote, true,
            git => GitCleanup.Remove(git.CheckRoot(m.Root), m.Path, m.Force, git)));
        router.On<FromPage.GitViewPruneCandidates>(m => Answer(m.RequestId, m.Remote, true,
            git => GitCleanup.Candidates(git.CheckRoot(m.Root), git)));
        router.On<FromPage.GitViewPruneBranches>(m => Answer(m.RequestId, m.Remote, true,
            git => GitCleanup.Prune(git.CheckRoot(m.Root), m.Branches, git)));
    }

    private void RegisterWrites(MessageRouter router)
    {
        router.On<FromPage.GitViewPushInfo>(m => Answer(m.RequestId, m.Remote, false,
            git => GitWrites.PushInfo(git.CheckRoot(m.Root), git)));
        router.On<FromPage.GitViewPush>(m => Answer(m.RequestId, m.Remote, true,
            git => GitWrites.Push(git.CheckRoot(m.Root), git)));
        router.On<FromPage.GitViewCommitCreate>(m => Answer(m.RequestId, m.Remote, true,
            git => GitWrites.Commit(git.CheckRoot(m.Root), m.Message, m.All, git)));
        router.On<FromPage.GitViewUndoCommit>(m => Answer(m.RequestId, m.Remote, true,
            git => GitWrites.Undo(git.CheckRoot(m.Root), git)));
        RegisterConflicts(router);
    }

    /// <summary>Merge conflicts (#113): a conflicted file read, settled, and the merge aborted.</summary>
    private void RegisterConflicts(MessageRouter router)
    {
        router.On<FromPage.GitViewConflict>(m => Answer(m.RequestId, m.Remote, false,
            git => GitConflicts.Read(git.CheckRoot(m.Root), m.Path, settings.Current.Changes.MaxFileKb * (long)BytesPerKb, git)));
        router.On<FromPage.GitViewResolve>(m => Answer(m.RequestId, m.Remote, true,
            git => GitConflicts.Resolve(git.CheckRoot(m.Root), m.Path, m.Text, m.Version, git, m.Stage)));
        router.On<FromPage.GitViewMergeAbort>(m => Answer(m.RequestId, m.Remote, true,
            git => GitConflicts.Abort(git.CheckRoot(m.Root), git)));
    }

    /// <summary>The repositories these folders are in, for the sidebar.</summary>
    private readonly Lock _refresh = new();
    private IReadOnlyList<string>? _nextFolders;
    private bool _force;

    private void RefreshStates(IReadOnlyList<string> folders, bool force)
    {
        lock (_refresh)
        {
            if (_nextFolders is null) { _ = Task.Run(PostStates); }
            _nextFolders = folders;
            _force |= force;
        }
    }

    private void PostStates()
    {
        IReadOnlyList<string> folders;
        bool force;
        lock (_refresh)
        {
            (folders, force) = (_nextFolders!, _force);
            _force = false;
        }
        try
        {
            // The branches show at once: counting the changes takes git a while in a big repository, or as Termilly starts.
            if (gitStatus.FirstLook(folders) is { Count: > 0 } first) { page.Post(new ToPage.GitStates(first)); }
            page.Post(new ToPage.GitStates(gitStatus.ForFolders(folders, force)));
        }
        finally
        {
            lock (_refresh)
            {
                if (ReferenceEquals(folders, _nextFolders) && !_force) { _nextFolders = null; }
                else { _ = Task.Run(PostStates); }
            }
        }
    }

    /// <summary>Runs a Git window request off the UI thread and answers it as gitview:result with the request's id.</summary>
    /// <param name="server">The SSH terminal whose server the repository is on (git runs there, through its host); null for this PC.</param>
    /// <param name="action">An action from a menu: its failure shows all git said; a view's, its first line.</param>
    private void Answer(string? requestId, string? server, bool action, Func<GitRunner, object?> read) => _ = Task.Run(() =>
    {
        object? data = null;
        string? error = null;
        try
        {
            data = read(server is null ? localGit : ServerGit(server));
        }
        catch (Exception e) when (Storage.IsFileError(e) || e is ArgumentException or InvalidOperationException or JsonException or FormatException)
        {
            error = action && e is GitFailedException failed ? failed.Detail : e.Message;
        }
        page.Post(new ToPage.GitViewResult(requestId, data, error));
    });

    /// <summary>git on the server an SSH terminal is connected to: its profile's ssh arguments and password helper.</summary>
    private SshGitRunner ServerGit(string terminal)
    {
        var ssh = SessionProfiles.SshCommand + " ";
        if (terminals.ProfileOf(terminal) is not { } profile || profile.Source != ProfileSources.Ssh ||
            !profile.CommandLine.StartsWith(ssh, StringComparison.OrdinalIgnoreCase))
        {
            throw new ArgumentException("This terminal isn't an SSH host or connection.");
        }
        return new SshGitRunner(runner, profile.CommandLine[ssh.Length..], profile.Environment);
    }
}

/// <summary>Agents in worktrees (Worktrees.cs, js/worktree.js): creating, checking and removing an agent's worktree.</summary>
internal sealed class WorktreeHandler(PageChannel page, Worktrees worktrees, WorktreeSetup setup, WorktreeWork work, WorktreeMerger merger, WorktreePublisher publisher) : IMessageHandler
{
    public void Register(MessageRouter router)
    {
        router.On<FromPage.WorktreeCreate>(m => Answer(m.RequestId, () =>
        {
            if (string.IsNullOrEmpty(m.Folder) || !Directory.Exists(m.Folder))
            {
                throw new IOException("Pick a folder inside a git repository.");
            }
            var created = worktrees.Create(m.Folder, m.Branch ?? "", m.Base, m.ChangesFrom);
            page.Post(new ToPage.WorktreeCreated(m.RequestId, created.Repo, created.Path, created.Branch, created.Copied));
        }));
        router.On<FromPage.WorktreeStatus>(m => Answer(m.RequestId, () =>
            page.Post(new ToPage.WorktreeState(m.RequestId, worktrees.Status(m.Repo ?? "", m.Path ?? "", m.Branch ?? "", m.Into)))));
        router.On<FromPage.WorktreeRemove>(m => Answer(m.RequestId, () =>
        {
            worktrees.Remove(m.Repo ?? "", m.Path ?? "", m.Branch ?? "", m.DeleteBranch, m.Force, m.BranchMerged);
            page.Post(new ToPage.WorktreeDone(m.RequestId));
        }));
        router.On<FromPage.WorktreeWork>(m => Answer(m.RequestId, () =>
            page.Post(new ToPage.WorktreeWorkInfo(m.RequestId, work.Info(m.Repo ?? "", m.Path ?? "", m.Branch ?? "", m.Into, m.Since, m.Ignored == true)))));
        router.On<FromPage.WorktreeMerge>(m => Answer(m.RequestId, () =>
        {
            var kind = m.Kind ?? SettingValues.MergeKind.Default;
            var merged = m.Commit is { Length: > 0 } commit
                ? merger.CommitAndMerge(m.Repo ?? "", m.Path ?? "", m.Branch ?? "", m.Into ?? "", kind, m.Message, commit)
                : merger.Merge(m.Repo ?? "", m.Path ?? "", m.Branch ?? "", m.Into ?? "", kind, m.Message, m.Stash == true);
            page.Post(new ToPage.WorktreeMerged(m.RequestId, merged.Commit, merged.Base, merged.Commits, merged.Before, merged.Place, merged.Head));
        }));
        RegisterPublishing(router);
        router.On<FromPage.WorktreeRename>(m => Answer(m.RequestId, () =>
            page.Post(new ToPage.WorktreeRenamed(m.RequestId, worktrees.Rename(m.Repo ?? "", m.Branch ?? "", m.To ?? "")))));
        // Started here, not on a worker: a Stop that follows at once finds it running.
        router.On<FromPage.WorktreeSetup>(m => _ = SetUpAsync(m));
        router.On<FromPage.WorktreeSetupStop>(m => setup.Stop(m.Path ?? ""));
    }

    /// <summary>The done card's ways out past a merge: the agent's commits, pushing them, bringing the base in.</summary>
    private void RegisterPublishing(MessageRouter router)
    {
        router.On<FromPage.WorktreeCommits>(m => Answer(m.RequestId, () =>
        {
            var commits = work.Commits(m.Repo ?? "", m.Branch ?? "", m.Into);
            page.Post(new ToPage.WorktreeCommitList(m.RequestId, commits.Commits, commits.Total));
        }));
        router.On<FromPage.WorktreePushOnto>(m => Answer(m.RequestId, () =>
        {
            publisher.PushOnto(m.Repo ?? "", m.Branch ?? "", m.From ?? "", m.Onto ?? "", m.Head ?? "");
            page.Post(new ToPage.WorktreeDone(m.RequestId));
        }));
        router.On<FromPage.WorktreePullBase>(m => Answer(m.RequestId, () =>
        {
            publisher.PullBase(m.Repo ?? "", m.Branch ?? "");
            page.Post(new ToPage.WorktreeDone(m.RequestId));
        }));
        router.On<FromPage.WorktreeUpdate>(m => Answer(m.RequestId, () =>
            page.Post(new ToPage.WorktreeUpdated(m.RequestId, merger.Update(m.Path ?? "", m.Into ?? "", m.KeepConflicts == true)))));
        router.On<FromPage.WorktreeUndoMerge>(m => Answer(m.RequestId, () =>
        {
            merger.Undo(m.Repo ?? "", m.Commit ?? "", m.Into ?? "", m.Before);
            page.Post(new ToPage.WorktreeDone(m.RequestId));
        }));
    }

    /// <summary>Runs a worktree's set-up command, and answers how it ended.</summary>
    private async Task SetUpAsync(FromPage.WorktreeSetup m)
    {
        try
        {
            var ended = await setup.RunAsync(m.Path ?? "", m.Command ?? "").ConfigureAwait(false);
            page.Post(new ToPage.WorktreeSetupDone(m.RequestId, ended.ExitCode, ended.Output, ended.Stopped));
        }
        catch (Exception ex) when (Storage.IsFileError(ex))
        {
            page.Post(new ToPage.WorktreeFailed(m.RequestId, ex.Message));
        }
    }

    /// <summary>Runs <paramref name="work"/> in the background; it answers, or its error does.</summary>
    private void Answer(string? requestId, Action work) => _ = Task.Run(() =>
    {
        try
        {
            work();
        }
        catch (Exception ex) when (Storage.IsFileError(ex))
        {
            var inTheWay = ex as UncommittedInTheWayException;
            page.Post(new ToPage.WorktreeFailed(requestId, ex.Message, inTheWay?.Files, inTheWay?.CanStash == true));
        }
    });
}

/// <summary>Workspace layouts (WorkspaceLayout.cs): exporting one to a .termilly.yml file, importing one, and finding one in a folder.</summary>
internal sealed class LayoutHandler(PageChannel page, IFileDialogs dialogs) : IMessageHandler
{
    private const string DefaultName = "workspace";

    public void Register(MessageRouter router)
    {
        router.On<FromPage.LayoutExport>(m => ExportAsync(m.Name ?? DefaultName, m.Layout));
        router.On<FromPage.LayoutImport>(_ => ImportAsync());
        router.On<FromPage.LayoutProbe>(m => Probe(m.RequestId, m.Dir));
    }

    private async Task ImportAsync()
    {
        if (await dialogs.PickLayoutToOpenAsync().ConfigureAwait(false) is { } file)
        {
            Post(null, file, found: false);
        }
    }

    private async Task ExportAsync(string name, JsonElement layout)
    {
        var (normalized, _) = WorkspaceLayout.Normalize((JsonObject)JsonNode.Parse(layout.GetRawText())!, null);
        if (normalized is null)
        {
            page.Post(new ToPage.LayoutError("This workspace has no terminals to write down."));
            return;
        }
        if (await dialogs.PickLayoutToSaveAsync($"{string.Concat(name.Split(Path.GetInvalidFileNameChars()))}{WorkspaceLayout.FileName}").ConfigureAwait(false) is not { } file)
        {
            return;
        }
        try
        {
            AppPaths.WriteAtomically(file, WorkspaceLayoutWriter.ToYaml(normalized));
            page.Post(new ToPage.LayoutExported(file));
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            page.Post(new ToPage.LayoutError(e.Message));
        }
    }

    /// <summary>Looks for .termilly.yml in a folder a workspace is about to open in.</summary>
    private void Probe(string? requestId, string? dir)
    {
        var path = string.IsNullOrWhiteSpace(dir) ? null : Path.Combine(AppPaths.ResolveWorkingDirectory(dir), WorkspaceLayout.FileName);
        if (path is null || !File.Exists(path))
        {
            page.Post(new ToPage.NoLayoutFound(requestId));
            return;
        }
        Post(requestId, path, found: true);
    }

    /// <param name="found">The page probed a folder for its .termilly.yml (layout:found), rather than imported a file (layout).</param>
    private void Post(string? requestId, string path, bool found)
    {
        JsonObject? layout = null;
        IReadOnlyList<string> warnings;
        try
        {
            (layout, warnings) = WorkspaceLayout.Parse(File.ReadAllText(path), Path.GetDirectoryName(path)!);
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            warnings = [e.Message];
        }
        if (found)
        {
            page.Post(new ToPage.LayoutFound(requestId, layout, warnings, path));
        }
        else
        {
            page.Post(new ToPage.ImportedLayout(requestId, layout, warnings, path));
        }
    }
}

/// <summary>A repository for a new workspace (RepoClone.cs, js/newworkspacesource.js): its branches, a folder's, and the clone.</summary>
internal sealed class RepoHandler(PageChannel page, RepoClone repos) : IMessageHandler
{
    public void Register(MessageRouter router)
    {
        router.On<FromPage.RepoBranches>(m => Answer(m.RequestId, () =>
        {
            var found = repos.Branches(m.Url ?? "");
            page.Post(new ToPage.RepoBranchList(m.RequestId, found.Default, found.Branches));
        }));
        router.On<FromPage.RepoFolder>(m => Answer(m.RequestId, () =>
        {
            var found = repos.Folder(m.Folder ?? "");
            page.Post(new ToPage.RepoFolderInfo(m.RequestId, found.IsRepo, found.Current, found.Branches, Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), RepoClone.Taken(m.Folder ?? "")));
        }));
        // Started here, not on a worker: a Stop that follows at once finds it running.
        router.On<FromPage.RepoClone>(m => _ = CloneAsync(m));
        router.On<FromPage.RepoCloneStop>(m => repos.Stop(m.Into ?? ""));
    }

    /// <summary>Clones, saying how far it got as git does, and answers with the folder, or why not.</summary>
    private async Task CloneAsync(FromPage.RepoClone m)
    {
        var into = m.Into ?? "";
        try
        {
            var cloned = await repos.CloneAsync(m.Url ?? "", into, CloneDepth.From(m.Depth), line => page.Post(new ToPage.RepoCloneProgress(into, line))).ConfigureAwait(false);
            page.Post(new ToPage.RepoCloned(m.RequestId, cloned));
        }
        catch (OperationCanceledException)
        {
            page.Post(new ToPage.RepoFailed(m.RequestId, "The clone was stopped.", Stopped: true));
        }
        catch (Exception ex) when (Storage.IsFileError(ex) || ex is ArgumentException)
        {
            page.Post(new ToPage.RepoFailed(m.RequestId, ex.Message));
        }
    }

    /// <summary>Runs <paramref name="work"/> in the background; it answers, or its error does.</summary>
    private void Answer(string? requestId, Action work) => _ = Task.Run(() =>
    {
        try
        {
            work();
        }
        catch (Exception ex) when (Storage.IsFileError(ex) || ex is ArgumentException)
        {
            page.Post(new ToPage.RepoFailed(requestId, ex.Message));
        }
    });
}
