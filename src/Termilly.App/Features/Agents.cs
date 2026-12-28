using System.Collections.Concurrent;
using System.IO;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// Coding agents in the terminals: Claude Code's hooks (AgentHooks, a pipe that also serves the termilly command and
/// MCP server), the `claude agents` fallback for unhooked Claude Code, each session's token use, Claude's own cost,
/// context and plan limits, and subagents. Follows Settings › Agents › Agent integration and Claude usage.
/// </summary>
internal sealed class AgentMonitor : IStartable, IDisposable
{
    /// <summary>The plan is read again at most this often.</summary>
    private static readonly TimeSpan PlanFresh = TimeSpan.FromHours(1);
    /// <summary>StopFailure's error when the plan's usage limit (or the API's own) refused the turn.</summary>
    private const string UsageLimitReached = "rate_limit";

    private readonly PageChannel _page;
    private readonly ISettingsStore _settings;
    private readonly TerminalSessions _terminals;
    private readonly ChangeStore _changes;
    private readonly IProcessRunner _runner;
    private readonly ClaudePlan _claudePlan;
    private readonly PageApi _api;
    private readonly BackgroundHost _host;
    /// <summary>Shells started before the page was up: their agents' reports wait with them for the page.</summary>
    private readonly EarlyShells _early;
    /// <summary>The commands agents run in the background, which their hooks start telling about.</summary>
    private readonly BackgroundTasks _tasks;
    /// <summary>Agent teams, told their members' states and costs.</summary>
    private readonly IAgentListener _listener;
    /// <summary>Terminals whose agent runs every command without asking: their permission hook is answered allow.</summary>
    private readonly IAllowEverything _allowed;
    /// <summary>What a starting agent is told besides the user's prompt.</summary>
    private readonly IAgentGuides _guides;
    /// <summary>Light or dark, for the Claude Code theme that follows the terminal's colours.</summary>
    private readonly IWindowMode _window;
    private readonly Lock _claudeFilesGate = new();
    private AgentHooks? _hooks;
    private ClaudeAgentsPoller? _poller;
    private readonly AgentSessionReaders _sessions;
    /// <summary>By agent, the token use of its session in each terminal, for the status bar; only while it's shown.</summary>
    private readonly ConcurrentDictionary<string, UsageTracker> _usage = new();
    /// <summary>By agent, the limits last sent from its session files: every token count carries them, most of them unchanged.</summary>
    private readonly ConcurrentDictionary<string, PlanLimits> _limits = new();
    private DateTime _planReadAt = DateTime.MinValue;
    private ClaudePlan.Info? _plan;

    public AgentMonitor(
        PageChannel page, ISettingsStore settings, TerminalSessions terminals, ChangeStore changes, IProcessRunner runner,
        ClaudePlan claudePlan, PageApi api, BackgroundHost host, EarlyShells early, BackgroundTasks tasks, IAgentListener listener,
        AgentSessionReaders sessions, IAllowEverything allowed, IAgentGuides guides, IWindowMode window)
    {
        _guides = guides;
        _window = window;
        _tasks = tasks;
        _allowed = allowed;
        _listener = listener;
        _sessions = sessions;
        (_page, _settings, _terminals, _changes, _runner, _claudePlan, _api, _host) = (page, settings, terminals, changes, runner, claudePlan, api, host);
        _early = early;
        settings.Saved += _ => Update();
        terminals.Restarting += Forget;
        terminals.Closed += Forget;
        terminals.Closed += guides.Forget;
    }

    private AppSettings Settings => _settings.Current;

    public void Start() => Update();

    /// <summary>
    /// A new terminal's environment with what Claude Code's hooks need to find this window (the claude shim first on
    /// PATH, the pipe, the hook settings), when agent integration is on.
    /// </summary>
    public IReadOnlyDictionary<string, string> WithAgent(IReadOnlyDictionary<string, string> environment, string terminal) =>
        _hooks is not null && Settings.Agents.Integration && File.Exists(AgentHooks.HookExe)
            ? SessionLaunch.WithAgent(environment, terminal, _hooks.PipeName, AgentHooks.ClaudeSettingsPath, AgentHooks.AgentDirectory)
            : environment;

    /// <summary>
    /// Starts or stops listening for agent hooks, and the `claude agents` fallback for unhooked Claude Code. Terminals
    /// started while it's off don't get the claude shim, so they stay unhooked until restarted (the fallback still
    /// covers them once it's on).
    /// </summary>
    private void Update()
    {
        // The pipe always listens: the termilly command and MCP server use it too. Agent integration decides whether
        // terminals get the claude shim, and so whether hooks report at all.
        _hooks ??= new AgentHooks(_sessions.MarkSelfReviewed(OnEvent), _host.PipeName, _api.HandleAsync, OnEdit, _allowed, _guides);
        if (Settings.Agents.Integration && File.Exists(AgentHooks.HookExe))
        {
            WriteClaudeFiles();
            Storage.Try(() => CopilotPlugin.Write(Path.GetDirectoryName(AgentHooks.ClaudeSettingsPath)!, AgentHooks.HookExe));
        }

        if (Settings.Agents.Integration && _poller is null && ClaudeAgentsPoller.FindClaude() is { } claude)
        {
            _poller = new ClaudeAgentsPoller(
                _runner,
                () => _terminals.Pids(),
                (id, state, message, session) =>
                {
                    Track(id, session, state, AgentKinds.Claude);
                    _page.Post(new ToPage.PolledAgent(id, state, message, session));
                },
                claude);
        }
        else if (!Settings.Agents.Integration && _poller is not null)
        {
            _poller.Dispose();
            _poller = null;
        }

        foreach (var sessions in _sessions.All)
        {
            if (sessions.Usage is { } usage)
            {
                UpdateUsage(sessions.Agent.Id, usage);
            }
        }
    }

    /// <summary>Starts or stops following an agent's token use, as the settings say.</summary>
    private void UpdateUsage(string agent, AgentUsage usage)
    {
        if (!(Settings.Agents.Integration && usage.Shown(Settings.Agents)))
        {
            if (_usage.TryRemove(agent, out var stopped))
            {
                stopped.Dispose();
            }
        }
        else if (!_usage.ContainsKey(agent))
        {
            _usage[agent] = new UsageTracker((id, used) => _page.Post(new ToPage.UsageReport(id, used)), usage.Source(limits => OnLimits(agent, usage, limits)));
        }
    }

    /// <summary>
    /// What the claude shim hands Claude Code: Termilly's hooks and its status line whenever Claude's session shows (Claude
    /// Code's own context and cost, and the plan limits, shown only with their setting on, see OnEvent; it stands in for the
    /// user's own, which it then runs), and Termilly's MCP server.
    /// </summary>
    private void WriteClaudeFiles()
    {
        // A settings save and a session's end (a hook, on the pipe's thread) can both write: one at a time, the last one whole.
        lock (_claudeFilesGate)
        {
            var userSettings = Path.Combine(ClaudeCodeFiles.ConfigDirectory(), ClaudeCodeFiles.Settings);
            Storage.Try(() => ClaudeHookSettings.Write(AgentHooks.ClaudeSettingsPath, AgentHooks.HookExe, Settings.Agents.ClaudeUsage, userSettings, _window.Light));
            Storage.Try(() => ClaudeMcpConfig.Write(AgentHooks.ClaudeMcpPath));
        }
    }

    private void Forget(string terminal)
    {
        foreach (var tracker in _usage.Values)
        {
            tracker.Forget(terminal);
        }
    }

    /// <summary>Follows the token use of the session a terminal reported (its status bar), if its agent's is read and shown.</summary>
    private void Track(string pane, string? session, string state, string agent)
    {
        var tracker = _usage.GetValueOrDefault(agent);
        if (state == AgentStates.Exited)
        {
            tracker?.Forget(pane);
        }
        else
        {
            tracker?.Track(pane, session);
        }
    }

    /// <summary>An account's limits, as its agent's last token count gave them (Codex's); sent when they change and are shown.</summary>
    private void OnLimits(string agent, AgentUsage usage, PlanLimits limits)
    {
        _listener.LimitsRead(null, agent, limits);
        if (limits == _limits.GetValueOrDefault(agent) || !(usage.Shown(Settings.Agents) && Settings.Agents.ClaudeLimits))
        {
            return;
        }
        _limits[agent] = limits;
        usage.ReportLimits?.Invoke(_page, limits);
    }

    /// <summary>
    /// An agent's hook reported in (on a pool thread); Unknown when the terminal isn't one of this window's. The change
    /// preview copies an edited file here, before the hook gets its answer and so before Claude's edit runs.
    /// </summary>
    private HookReply OnEvent(AgentEvent e) => OnEvent(e, remote: false);

    /// <summary>
    /// Claude Code's hook on a server, reported through the terminal (remote:hook): the pane is the page's own (a tmux
    /// pane has no session here), and the change preview and usage, which read files on this PC, are left out.
    /// </summary>
    public void OnRemoteEvent(AgentEvent e) => OnEvent(e, remote: true);

    /// <summary>An approval the page read off a terminal's screen (ScreenApprovals), heard as the agent's own hook would be.</summary>
    public void OnScreenEvent(AgentEvent e) => OnEvent(e);

    /// <summary>
    /// An agent without hooks changed state, as the page read it from its own reports: its token use is followed and the
    /// listener (a team) hears of it, as of a hook's event, and of its moving to another session itself. Only a state
    /// Termilly knows is passed on.
    /// </summary>
    public void OnReported(string pane, string agent, string? session, string state, bool replaced)
    {
        if (!AgentStates.Reported.Contains(state) || AgentDefinitions.Named(agent) is null)
        {
            return;
        }
        Track(pane, session, state, agent);
        if (replaced && session is { Length: > 0 })
        {
            _listener.SessionReplaced(pane, session);
        }
        _listener.Changed(pane, state, session);
    }

    /// <summary>An agent resumed at start is up: logged (the page's "agent back" may come later), and its early shell taken over.</summary>
    private void MarkSessionStart(AgentEvent e, bool remote)
    {
        if (e.Event == HookEvents.SessionStart && !remote)
        {
            StartupLog.Mark($"agent {e.Pane}: session start heard ({e.Source})");
            _early.Get(e.Pane)?.AgentUp();
        }
    }

    private HookReply OnEvent(AgentEvent e, bool remote)
    {
        MarkSessionStart(e, remote);
        if (!remote && !_terminals.Has(e.Pane))
        {
            return HookReply.Unknown;
        }
        var settings = Settings;
        var reply = settings.Changes.Enabled && !remote ? _changes.OnEvent(e, settings) : HookReply.Ok;
        if (e.Subagent is not null || e.Event is HookEvents.SubagentStart or HookEvents.SubagentStop)
        {
            PostSubagent(e);
        }
        if (!remote)
        {
            _tasks.OnEvent(e); // a server's task files aren't on this PC
        }
        if (e.Allowed)
        {
            _page.Post(new ToPage.AgentAllowed(e.Pane, e.Tool, e.Command ?? e.Target ?? e.File));
        }
        var limitsShown = settings.Agents.ClaudeUsage && settings.Agents.ClaudeLimits;
        if (AgentHooks.StateFor(e) is { } state)
        {
            _poller?.Hooked(e.Pane, e.Session, ended: state == AgentStates.Exited);
            // Token use is read from the agent's own files on this PC: Claude Code's transcripts, Codex's rollouts.
            if (!remote)
            {
                TrackHere(e, state);
            }
            // A view picked in the session (/tui fullscreen) holds from the next start: Termilly's classic one, which
            // --settings would keep, is only for users who haven't picked one.
            if (!remote && state == AgentStates.Exited && e.Agent == AgentKinds.Claude && settings.Agents.Integration)
            {
                WriteClaudeFiles();
            }
            if (limitsShown)
            {
                RefreshPlan(); // the plan's name shows before the first limits do
            }
            var report = new ToPage.HookedAgent(e.Pane, state, e.Event, e.Tool, e.Message, e.Reason, e.Session, e.Target ?? e.File, e.Folder, e.Prompt, e.Agent, remote, e.Command, e.Reply, SessionSources.StartsNew(e.Event, e.Source));
            // An agent started before the page was up may report before the page knows its terminal, which would drop it.
            if (remote || _early.Get(e.Pane)?.Keep(() => _page.Post(report)) != true)
            {
                _page.Post(report);
            }
        }
        PostStatus(e, settings, limitsShown, remote);
        if (remote && e.Account is { } account)
        {
            _page.Post(new ToPage.AccountReport(e.Pane, e.Session, account.Org, account.Billing, account.Plan, account.Machine));
        }
        return reply;
    }

    /// <summary>
    /// An agent on this PC changed state: its token use is followed, and the listener (a team) hears of it, and of the
    /// agent's own /clear moving it to a new session.
    /// </summary>
    private void TrackHere(AgentEvent e, string state)
    {
        Track(e.Pane, e.Session, state, e.Agent);
        if (e.Event == HookEvents.SessionStart && SessionSources.Replaces(e.Source) && e.Session is { Length: > 0 } session)
        {
            _listener.SessionReplaced(e.Pane, session);
        }
        _listener.Changed(e.Pane, AgentHooks.ToListener(e, state), e.Session);
        if (e.Event == HookEvents.StopFailure && e.Reason == UsageLimitReached)
        {
            _listener.LimitReached(e.Pane, e.Session, e.Message);
        }
    }

    /// <summary>
    /// What Claude Code's status line and a subagent's end report: limits, cost, context. A cost reported through the
    /// terminal (<paramref name="remote"/>) is shown but never reaches the listener: team members run on this PC, and
    /// whatever runs in a member's terminal can print such a report.
    /// </summary>
    private void PostStatus(AgentEvent e, AppSettings settings, bool limitsShown, bool remote)
    {
        if (!remote && e.Status?.Limits is { } used)
        {
            _listener.LimitsRead(e.Pane, AgentKinds.Claude, used);
        }
        if (e.Status?.Limits is { } limits && limitsShown)
        {
            // This terminal's: another terminal's Claude may be signed in to another account.
            _page.Post(new ToPage.LimitsReport(e.Pane, e.Session, limits.FiveHour, limits.SevenDay));
            RefreshPlan();
        }
        // Claude's own cost for the session (status line): per terminal, for the sidebar, header and day totals.
        if (e.Status?.Cost is { } cost)
        {
            if (!remote)
            {
                _listener.Spent(e.Pane, (decimal)cost.Usd, e.Session);
            }
            _page.Post(new ToPage.CostReport(e.Pane, e.Session, cost.Usd, cost.DurationMs));
        }
        if (e.Event == HookEvents.SubagentStop && e.Subagent is { AgentId: { } subagent, Transcript: { } transcript })
        {
            _ = Task.Run(() => PostSubagentCost(e.Pane, e.Session ?? subagent, subagent, transcript));
        }
        if (e.Status?.Context is { } context && settings.Agents.ClaudeUsage)
        {
            // Claude Code's own context figures for this terminal's session; the page prefers them to the transcript's.
            _page.Post(new ToPage.ContextReport(e.Pane, e.Session, context.Used, context.Size, context.Tokens, e.Status.Model));
        }
        if (e.Status?.Effort is { } effort)
        {
            // The model picker's effort slider and the status bar's effort (js/modelpicker.js), whatever else it says.
            _page.Post(new ToPage.EffortReport(e.Pane, e.Session, effort));
        }
    }

    /// <summary>Subagents get rows under their terminal (js/subagents.js): an Agent call, their start and stop, their tools.</summary>
    private void PostSubagent(AgentEvent e)
    {
        var s = e.Subagent;
        _page.Post(new ToPage.SubagentRow(
            e.Pane, e.Event, s?.AgentId, s?.AgentType, s?.ToolUseId, s?.Description, s?.SubagentType, s?.Background ?? false,
            s?.LaunchedId, e.Tool, e.Target ?? e.File, e.Event == HookEvents.SubagentStop ? e.Message : null, e.Session));
    }

    /// <summary>A subagent finished: its transcript's tokens, priced (Pricing.cs), for its row.</summary>
    /// <param name="session">A subagent's transcript lines carry the parent session's id.</param>
    private void PostSubagentCost(string pane, string session, string subagent, string transcript)
    {
        var usage = new TranscriptUsage(transcript, session, sidechain: true);
        usage.Read();
        var u = usage.Usage;
        _page.Post(new ToPage.SubagentCost(pane, subagent, u.EstimatedUsd, u.Model, u.Input + u.CacheWrite + u.CacheRead, u.Output));
    }

    /// <summary>
    /// Which plan the user is on (`claude auth status`): read with the first limits and then hourly at most, and the
    /// last answer sent again with every limits update (a reloaded page has lost it).
    /// </summary>
    public void RefreshPlan()
    {
        if (_plan is { } known)
        {
            _page.Post(new ToPage.PlanReport(known.Subscription, known.AuthMethod, known.Org, known.Billing));
        }
        if (DateTime.UtcNow - _planReadAt < PlanFresh || ClaudeAgentsPoller.FindClaude() is not { } claude)
        {
            return;
        }
        _planReadAt = DateTime.UtcNow;
        _ = Task.Run(async () =>
        {
            if (await _claudePlan.ReadAsync(claude).ConfigureAwait(false) is { } plan)
            {
                _plan = plan;
                _page.Post(new ToPage.PlanReport(plan.Subscription, plan.AuthMethod, plan.Org, plan.Billing));
            }
        });
    }

    /// <summary>Claude's edit itself, sent when OnEvent asked for it (change preview, "full edit" mode).</summary>
    private void OnEdit(EditContent edit)
    {
        var settings = Settings;
        if (_terminals.Has(edit.Pane) && settings.Changes.Enabled && settings.Changes.Source == SettingValues.ChangeSource.FullEdits)
        {
            _changes.OnEdit(edit, settings);
        }
    }

    public void Dispose()
    {
        _hooks?.Dispose();
        _poller?.Dispose();
        foreach (var tracker in _usage.Values)
        {
            tracker.Dispose();
        }
    }
}

/// <summary>
/// The models Codex offers, for the status bar's model picker (read from its cache when asked), and the one picked
/// there, kept for new sessions.
/// </summary>
internal sealed class CodexModelsHandler(PageChannel page) : IMessageHandler
{
    public void Register(MessageRouter router)
    {
        router.On<FromPage.CodexModelsAsk>(_ => Task.Run(Send));
        router.On<FromPage.CodexModelPicked>(m => Task.Run(() =>
        {
            // The page hears what new sessions start with now, for the terminals that haven't said their model yet.
            if (CodexStartSettings.Save(m.Model, m.Effort))
            {
                Send();
            }
        }));
    }

    private void Send()
    {
        var models = CodexModels.Read();
        page.Post(new ToPage.CodexModelList(models, CodexModels.Default(models), CodexModels.DefaultEffort()));
    }
}

/// <summary>The models GitHub Copilot's account may use, for the status bar's model picker (read from its sessions when asked).</summary>
internal sealed class CopilotModelsHandler(PageChannel page) : IMessageHandler
{
    public void Register(MessageRouter router) =>
        router.On<FromPage.CopilotModelsAsk>(_ => Task.Run(() =>
            page.Post(new ToPage.CopilotModelList(CopilotFiles.AvailableModels(CopilotFiles.SessionsDirectory())))));
}

/// <summary>Termilly's shell integration on servers (shell/remote): installing and removing it, and what its hooks report.</summary>
internal sealed class RemoteHandler(PageChannel page, AgentMonitor agents) : IMessageHandler
{
    /// <summary>
    /// A server's hook reports, handled in the order the terminal printed them. Handled side by side, a turn's last
    /// PostToolUse ("working") could reach the page after its Stop ("done") and leave the terminal spinning.
    /// </summary>
    private readonly InOrder<AgentEvent> _remoteEvents = new(agents.OnRemoteEvent);

    public void Register(MessageRouter router)
    {
        router.On<FromPage.RemoteHook>(m =>
        {
            if (AgentHooks.ParseRemote(m.Id, m.Event, m.Payload) is { } remoteEvent)
            {
                _ = _remoteEvents.Add(remoteEvent);
            }
        });
        router.On<FromPage.AgentReported>(m => agents.OnReported(m.Id, m.Agent, m.Session, m.State, m.Replaced));
        router.On<FromPage.RemoteInstall>(m => Task.Run(() => PostInstall(m.Id)));
        router.On<FromPage.RemoteRemove>(m => page.Post(new ToPage.RemoteRemove(m.Id, RemoteIntegration.RemoveCommand)));
    }

    /// <summary>"Set up Termilly on this host": the line to type, then the installer it reads (js/remotehost.js).</summary>
    private void PostInstall(string id)
    {
        try
        {
            var payload = RemoteIntegration.Payload();
            page.Post(new ToPage.RemoteInstall(id, RemoteIntegration.InstallCommand(payload.Length), payload));
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            page.Post(new ToPage.RemoteInstallFailed(id, e.Message));
        }
    }
}
