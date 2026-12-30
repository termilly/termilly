using Termilly.Desktop.Conversations;
using Microsoft.Extensions.DependencyInjection;
using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Phone;
using Termilly.Desktop.Security;
using Termilly.Desktop.Teams;
using Termilly.Pty;

namespace Termilly.Desktop.Services;

/// <summary>
/// The shared services, for the composition root on each system: MainWindow on Windows, Program on Linux. Each adds
/// its own platform services (AddPlatform, its keyring and fonts) and builds the container once its window exists.
/// Everything is one instance for the window's life; the container disposes them when the window closes.
/// </summary>
internal static class Composition
{
    public static IServiceCollection AddTermilly(this IServiceCollection services) => services
        // Storage: settings, and the vault with what it encrypts.
        .AddSingleton<ISettingsStore, SettingsStore>()
        .AddSingleton<WindowTheme>()
        .AddSingleton<IWindowMode>(s => s.GetRequiredService<WindowTheme>())
        .AddSingleton(_ => Vault.Open(AppPaths.DataDirectory))
        .AddSingleton<WorkspaceStore>()
        .AddSingleton<TodoLists>()
        .AddSingleton(s => new TaskFileStore(Path.Combine(AppPaths.DataDirectory, TaskFileStore.FolderName), s.GetRequiredService<TimeProvider>()))
        .AddSingleton<SessionSnapshot>()
        .AddSingleton<HistoryStore>()
        .AddSingleton<EarlierOutput>()
        .AddSingleton<HistoryManager>()
        .AddSingleton<CommandHistory>()
        .AddSingleton<HistorySync>()
        // Programs Termilly runs, and what it reads with them.
        .AddSingleton<IProcessRunner, ProcessRunner>()
        .AddSingleton<IProgramStarter, ProgramStarter>()
        .AddSingleton(_ => UpdateDownload.Create())
        .AddSingleton<LocalGit>()
        .AddSingleton<LocalGitRunner>()
        .AddSingleton<GitHub>()
        .AddSingleton<IGitHub>(s => s.GetRequiredService<GitHub>())
        .AddSingleton<IGitHubPulls>(s => s.GetRequiredService<GitHub>())
        .AddSingleton<IGitHubBranchPulls>(s => s.GetRequiredService<GitHub>())
        .AddSingleton<IGitHubStar, GitHubStar>()
        .AddSingleton<GitStatus>()
        .AddSingleton<Worktrees>()
        .AddSingleton<WorktreeSetup>()
        .AddSingleton<WorktreeWork>()
        .AddSingleton<WorktreeMerger>()
        .AddSingleton<WorktreePublisher>()
        .AddSingleton<RepoClone>()
        .AddSingleton<Sftp>()
        .AddSingleton<FileCopies>()
        .AddSingleton<FolderTree>()
        .AddSingleton<FileSearch>()
        .AddSingleton<DynamicSources>()
        .AddSingleton<ClaudePlan>()
        .AddSingleton<IClaudeModelSource, ClaudeModelSource>()
        .AddSingleton(_ => new ClaudeModelCache(Path.Combine(AppPaths.DataDirectory, ClaudeModelCache.FileName)))
        .AddSingleton<IInstalledAgents, InstalledAgents>()
        .AddSingleton(_ => new ChangeStore())
        .AddSingleton<ChangePreview>()
        .AddSingleton(s => new NamedFiles(s.GetRequiredService<LocalGit>(), s.GetRequiredService<TimeProvider>(), UsageTracker.ProjectsDirectory()))
        // The page, and what the features share.
        .AddSingleton<PageChannel>()
        .AddSingleton<QuitGate>()
        .AddSingleton<Credentials>()
        .AddSingleton<TerminalSessions>()
        .AddSingleton<BackgroundHost>()
        .AddSingleton<TmuxClients>()
        .AddSingleton<PageBoot>()
        .AddSingleton<LastSnapshot>()
        .AddSingleton<PhoneStore>()
        .AddSingleton<PhoneLive>()
        .AddSingleton<ClipStore>()
        .AddSingleton<PhoneClips>()
        .AddSingleton<RemotePcStore>()
        .AddSingleton<IDeviceFacts, SystemDeviceFacts>()
        .AddSingleton<IPcConnector, PcConnector>()
        .AddSingleton<ScheduleReports>()
        .AddSingleton(_ => new ScheduleRunner(PseudoTerminal.Start))
        .AddSingleton<PromptHistory>()
        .AddSingleton<PromptLineStore>()
        .AddSingleton<RemotePcFiles>()
        .AddSingleton<PcFilesApi>()
        .AddSingleton<PcPromptsApi>()
        .AddSingleton<PcChats>()
        .AddSingleton<PcPicturesApi>()
        .AddSingleton<PcAgentApis>()
        .AddStartable<ProfileCatalog>()
        .AddStartable<ActivityWatcher>()
        .AddStartable<HistoryWatch>()
        // Agent teams: teams, runs, and the engine that follows their members' agents.
        .AddSingleton<IMemberLibrary>(_ => new MemberLibraryFile(Path.Combine(AppPaths.DataDirectory, MemberLibraryFile.FileName)))
        .AddSingleton(p => new LinkedTeams(
            new TeamDefinitionsFile(Path.Combine(AppPaths.DataDirectory, TeamDefinitionsFile.FileName), p.GetRequiredService<TeamDefaults>()),
            p.GetRequiredService<IMemberLibrary>(), p.GetRequiredService<TeamDefaults>()))
        .AddSingleton<ITeamDefinitions>(p => p.GetRequiredService<LinkedTeams>())
        .AddSingleton<ITeamMembers>(p => p.GetRequiredService<LinkedTeams>())
        .AddSingleton<IRoleFiles>(_ => new RoleFilesOnDisk(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)))
        .AddSingleton<ISavedGoals>(_ => new SavedGoalsFile(Path.Combine(AppPaths.DataDirectory, SavedGoalsFile.FileName)))
        .AddSingleton<ITeamRuns, TeamRunsFile>()
        .AddSingleton<TeamPageBridge>()
        .AddSingleton<ITeamTerminals>(p => p.GetRequiredService<TeamPageBridge>())
        .AddSingleton<ITeamView>(p => p.GetRequiredService<TeamPageBridge>())
        .AddSingleton<ITeamGit, TeamGit>()
        .AddSingleton<ITeamFinish, TeamFinishGit>()
        .AddSingleton<ITeamTodo, TeamTodo>()
        .AddSingleton<ITeamFiles, TeamFiles>()
        .AddSingleton(TeamDefaults.Ours)
        .AddSingleton<ICheckMemory>(_ => new CheckMemoryFile(Path.Combine(AppPaths.DataDirectory, CheckMemoryFile.FileName)))
        .AddSingleton<TeamChecks>()
        .AddSingleton<TeamEngine>()
        .AddSingleton<TeamApi>()
        .AddSingleton<IAgentListener, TeamAgentListener>()
        .AddSingleton<IAllowEverything, AllowEverythingTerminals>()
        .AddSingleton<IAgentGuides>(p => new AgentGuides(p.GetRequiredService<PageApi>().AskMethodAsync, Path.Combine(Path.GetDirectoryName(AgentHooks.ClaudeSettingsPath)!, AgentFiles.Guides)))
        .AddStartable<AgentMonitor>()
        // After the agent hooks listen: the agents it starts report to them (EarlyAgents).
        .AddSingleton<EarlyShells>()
        // Each agent's sessions: the compact view, token use, and its background commands, whose processes Stop ends.
        .AddSingleton(TimeProvider.System)
        .AddSingleton(_ => new ClaudeTaskOutput())
        .AddSingleton(p => AgentSessionReaders.ForThisUser(
            p.GetRequiredService<ClaudeTaskOutput>(), p.GetRequiredService<IProcessRunner>(), p.GetRequiredService<IInstalledAgents>()))
        .AddSingleton<ITaskProcesses, TaskProcesses>()
        .AddSingleton<ISavedTasks, SavedTasksFile>()
        .AddHandler<BackgroundTasks>()
        .AddSingleton<ITeamBackgroundWork>(p => p.GetRequiredService<BackgroundTasks>())
        // Their output live, for the task viewer: only Claude Code's task output files.
        .AddSingleton<ITaskFiles>(p => p.GetRequiredService<ClaudeTaskOutput>())
        .AddSingleton<IOutputFiles, OutputFiles>()
        .AddHandler<TaskOutputFeed>()
        .AddStartable<EarlyAgents>()
        .AddStartable<RetiredAssistantKey>()
        .AddStartable<RetiredPhonePairings>()
        // Each feature's messages.
        .AddSingleton(_ => TestDriverOptions.FromEnvironment())
        .AddHandler<TestDriver>()
        .AddHandler<WindowHandler>()
        .AddHandler<PageApi>()
        .AddHandler<TerminalHandler>()
        .AddHandler<SystemHandler>()
        .AddSingleton<IProcessCounter, ProcessCounter>()
        .AddSingleton<IComputerCounter, ComputerCounter>()
        .AddSingleton<UsageMeter>()
        .AddSingleton<ServerMeter>()
        .AddHandler<UsageHandler>()
        .AddHandler<DeviceHandler>()
        .AddHandler<SettingsHandler>()
        .AddHandler<HistoryHandler>()
        .AddHandler<EarlierHandler>()
        .AddConversations()
        .AddHandler<ConversationsHandler>()
        .AddHandler<HandOverHandler>()
        .AddHandler<HistoryManageHandler>()
        .AddHandler<SecurityHandler>()
        .AddHandler<RemoteHandler>()
        .AddHandler<ScreenApprovalsHandler>()
        .AddHandler<ClaudeModelsHandler>()
        .AddHandler<CodexModelsHandler>()
        .AddHandler<CopilotModelsHandler>()
        .AddHandler<AllowEverythingHandler>()
        .AddHandler<RepoSnippetsHandler>()
        .AddHandler<RepoGuidesHandler>()
        .AddSingleton<IPlanRefresh, ClaudePlanRefresh>()
        .AddSingleton<IPlanRefresh, CodexPlanRefresh>()
        .AddHandler<PlanRefreshHandler>()
        .AddHandler<ChangesHandler>()
        .AddHandler<PromptsHandler>()
        .AddSingleton<ICopilotAccount, CopilotAccount>()
        .AddSingleton<IQuietAgent, QuietAgent>()
        .AddSingleton<ITaskNamer, AgentTaskNamer>()
        .AddHandler<TaskNamesHandler>()
        .AddSingleton<IPromptShortener, AgentPromptShortener>()
        .AddHandler<PromptLinesHandler>()
        .AddHandler<CompactFeed>()
        .AddHandler<CompactSessions>()
        .AddHandler<CompactPictures>()
        .AddHandler<CompactFiles>()
        .AddHandler<GitHandler>()
        .AddHandler<GitHubHandler>()
        .AddHandler<WorktreeHandler>()
        .AddHandler<RepoHandler>()
        .AddHandler<LayoutHandler>()
        .AddHandler<NotepadHandler>()
        .AddHandler<ScriptFiles>()
        .AddHandler<StartFilesHandler>()
        .AddHandler<SchemeFileHandler>()
        .AddHandler<BackgroundHandler>()
        .AddHandler<ScheduleHandler>()
        .AddHandler<TodoIssues>()
        .AddHandler<TodoLinks>()
        .AddHandler<TaskFilesHandler>()
        .AddHandler<TeamsHandler>()
        .AddHandler<RoleFilesHandler>()
        .AddHandler<SavedGoalsHandler>()
        .AddHandler<AgentRulesHandler>()
        .AddHandler<SshHandler>()
        .AddHandler<FilesHandler>()
        .AddHandler<PreviewWatchHandler>()
        .AddHandler<ActionHandler>()
        .AddHandler<SoundHandler>()
        .AddHandler<SyncHandler>()
        .AddHandler<UpdateHandler>()
        .AddHandler<PhoneHandler>()
        .AddSingleton<PastedPictures>()
        .AddHandler<ClipboardHandler>()
        .AddHandler<RemoteWatches>()
        .AddHandler<RemotePcsHandler>()
        .AddSingleton<PageHost>();

    /// <summary>A service that's started once the window is up, as itself and as one of the <see cref="IStartable"/>s.</summary>
    private static IServiceCollection AddStartable<T>(this IServiceCollection services)
        where T : class, IStartable => services
        .AddSingleton<T>()
        .AddSingleton<IStartable>(provider => provider.GetRequiredService<T>());

    /// <summary>A feature's message handler, as itself (other features may use it) and as one of the <see cref="IMessageHandler"/>s.</summary>
    private static IServiceCollection AddHandler<T>(this IServiceCollection services)
        where T : class, IMessageHandler
    {
        services.AddSingleton<T>().AddSingleton<IMessageHandler>(provider => provider.GetRequiredService<T>());
        if (typeof(IStartable).IsAssignableFrom(typeof(T)))
        {
            services.AddSingleton(provider => (IStartable)provider.GetRequiredService<T>());
        }
        return services;
    }
}
