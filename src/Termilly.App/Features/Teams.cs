using System.IO;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;
using Termilly.Desktop.Teams;

namespace Termilly.Desktop.Features;

/// <summary>The members' terminals and what the page shows of runs, through page messages: the page owns terminals.</summary>
internal sealed class TeamPageBridge(PageChannel page) : ITeamTerminals, ITeamView
{
    public void Open(MemberLaunch l) => page.Post(new ToPage.TeamOpen(l.Run, l.Member, l.Name, l.Agent, l.Model, l.ReadOnly, l.Folder, l.Prompt, l.Resume, l.Shown, l.Launch, l.AllowEverything, l.AllowEdits, l.Effort));

    public void Type(string pane, string text) => page.Post(new ToPage.TeamType(pane, text));

    public void Close(string pane) => page.Post(new ToPage.TeamClose(pane));

    public void RunChanged(TeamRun run) => page.Post(new ToPage.TeamRunChanged(run));

    public void NeedsYou(TeamRun run, InboxItem item, bool again = false) => page.Post(new ToPage.TeamNeedsYou(run.Id, run.Name, item, again));

    public void StillAsks(string pane) => page.Post(new ToPage.TeamStillAsks(pane));
}

/// <summary>Agents' states from their hooks, for the teams their terminals are members of.</summary>
internal sealed class TeamAgentListener(TeamEngine engine) : IAgentListener
{
    public void Changed(string pane, string state, string? session) => engine.AgentState(pane, state, session, null);

    public void SessionReplaced(string pane, string session) => engine.SessionReplaced(pane, session);

    public void LimitReached(string pane, string? session, string? said) => engine.LimitReached(pane, session, said);

    public void LimitsRead(string? pane, string agent, PlanLimits limits) => engine.LimitsRead(pane, agent, limits);

    public void Spent(string pane, decimal usd, string? session) => engine.AgentState(pane, "", session, usd);
}

/// <summary>
/// Agent teams' page messages: teams saved and deleted, runs started, what you do in them, and the members'
/// terminals opening and closing. A tick every half minute moves questions to you, reminds and puts idle members to sleep.
/// </summary>
internal sealed class TeamsHandler(PageChannel page, TeamEngine engine, ITeamDefinitions teams, ITeamMembers members, TeamDefaults defaults, TeamChecks checks) : IMessageHandler, IStartable, IDisposable
{
    private static readonly TimeSpan TickEvery = TimeSpan.FromSeconds(30);
    /// <summary>Why a save with no team in it wasn't written.</summary>
    private const string NoTeam = "No team to save.";
    /// <summary>Why a save with no member in it wasn't written.</summary>
    private const string NoMember = "No member to save.";
    private Timer? _timer;
    /// <summary>Whether the runs carried on after this start yet: once, when the page first asks for them.</summary>
    private int _carriedOn;

    public void Start() => _timer = new Timer(_ => Guarded(engine.Tick), null, TickEvery, TickEvery);

    public void Dispose() => _timer?.Dispose();

    public void Register(MessageRouter router)
    {
        router.On<FromPage.TeamsLoad>(_ =>
        {
            if (Interlocked.Exchange(ref _carriedOn, 1) == 0)
            {
                engine.AfterRestart();
            }
            SendState();
        });
        router.On<FromPage.TeamSave>(m => WriteTeams(m.RequestId, () => teams.Save(m.Team ?? throw new TeamRuleException(NoTeam))));
        router.On<FromPage.TeamDelete>(m => WriteTeams(m.RequestId, () => teams.Delete(m.Id)));
        router.On<FromPage.MemberSave>(m => WriteTeams(m.RequestId, () => members.SaveMember(m.Member ?? throw new TeamRuleException(NoMember))));
        router.On<FromPage.MemberDelete>(m => WriteTeams(m.RequestId, () => members.DeleteMember(m.Id)));
        router.On<FromPage.TeamStart>(m => Task.Run(() =>
        {
            try
            {
                var todo = m.TodoTask is { Length: > 0 } t ? new RunTodo(t, m.TodoOwner) : null;
                var run = engine.Start(new RunStart(m.TeamId, m.Goal, m.Folder, m.BaseBranch, m.Check ?? checks.Typed(m.Folder), m.Show, todo, Workspace: m.Workspace, Also: m.AlsoTasks, Title: m.TodoTitle ?? "", Files: m.Files, Caption: m.Caption ?? "", AllowEverything: m.AllowEverything,
                    Team: m.Team, Plan: m.Plan, Branch: m.Branch ?? "", AllowEdits: m.AllowEdits));
                page.Post(new ToPage.TeamStarted(m.RequestId, run.Id, null));
                if (m is { KeepCheck: true, Check: { } typed })
                {
                    checks.Keep(m.Folder, typed);
                }
            }
            catch (Exception e) when (e is TeamRuleException or IOException)
            {
                page.Post(new ToPage.TeamStarted(m.RequestId, null, e.Message));
            }
        }));
        router.On<FromPage.TeamCheckAsk>(m => Task.Run(() => page.Post(new ToPage.TeamCheckOffer(m.RequestId, checks.Offer(m.Folder)))));
        router.On<FromPage.TeamAction>(m => _ = ActAsync(m));
        router.On<FromPage.TeamMemberOpened>(m => Guarded(() => engine.MemberOpened(m.Run, m.Member, m.Pane, m.Launch)));
        router.On<FromPage.TeamMemberClosed>(m => engine.PaneClosed(m.Pane));
    }

    private void SendState() => page.Post(new ToPage.TeamsState(engine.Teams(), engine.Runs(), defaults.ForPage(), members.Members()));

    /// <summary>
    /// A team saved or deleted: the page gets the teams as they are, then whether the write went through, so it says
    /// the team was saved only once it was.
    /// </summary>
    private void WriteTeams(string requestId, Action write)
    {
        string? error = null;
        SpecialistRefusal? refused = null;
        try
        {
            write();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or TeamRuleException)
        {
            error = e.Message;
            refused = (e as SpecialistRefusedException)?.At;
        }
        SendState();
        page.Post(new ToPage.TeamDone(requestId, error, refused));
    }

    private async Task ActAsync(FromPage.TeamAction m)
    {
        string? error = null;
        try
        {
            await (m.Action switch
            {
                // Off the window's thread from the start: git is asked before the first wait.
                TeamActions.Land when m.Task is { } n => Task.Run(() => engine.LandAsync(m.Run, n)),
                TeamActions.Finish => engine.FinishAsync(m.Run, m.Finish ?? throw new TeamRuleException("Pick where the changes go.")),
                TeamActions.MergeCommitted => engine.MergeCommittedAsync(m.Run),
                TeamActions.FinishAgain => engine.FinishAgainAsync(m.Run),
                _ => Task.Run(() => Act(m)),
            }).ConfigureAwait(false);
        }
        catch (Exception e) when (e is TeamRuleException or IOException)
        {
            error = e.Message;
        }
        if (m.Action is TeamActions.Delete or TeamActions.Abort)
        {
            SendState(); // the run is gone (an Abort can fail after it went): the page gets the runs that are left
        }
        page.Post(new ToPage.TeamDone(m.RequestId, error));
    }

    private void Act(FromPage.TeamAction m)
    {
        switch (m.Action)
        {
            case TeamActions.Approve: engine.ApprovePlan(m.Run, m.Answers, m.Item, m.Text); break;
            case TeamActions.SharedFiles: engine.ChooseShared(m.Run, m.Item ?? "", m.Shared, m.Text); break;
            case TeamActions.CheckAgain: engine.CheckAgain(m.Run); break;
            case TeamActions.AboutPlan: engine.AboutPlan(m.Run, m.Text ?? ""); break;
            case TeamActions.Answer: engine.Answer(m.Run, m.Item ?? "", m.Text ?? ""); break;
            case TeamActions.CloseGoal: engine.CloseGoal(m.Run); break;
            case TeamActions.Pause: engine.Pause(m.Run, paused: true); break;
            case TeamActions.Unpause: engine.Pause(m.Run, paused: false); break;
            case TeamActions.CloseForNow: engine.CloseForNow(m.Run); break;
            case TeamActions.Resume: engine.Resume(m.Run); break;
            case TeamActions.Retry when m.Task is { } n: engine.Retry(m.Run, n); break;
            case TeamActions.Show: engine.Show(m.Run, m.Member ?? "", m.Shown); break;
            case TeamActions.MoveTo when m.Text is { Length: > 0 } workspace: engine.MoveTo(m.Run, workspace); break;
            case TeamActions.Delete: engine.Delete(m.Run); break;
            case TeamActions.Abort: engine.Abort(m.Run); break;
            case TeamActions.UndoMerge: engine.UndoMerge(m.Run); break;
            case TeamActions.CloseRun: engine.CloseRun(m.Run); break;
            case TeamActions.ResolveConflicts: engine.ResolveConflicts(m.Run); break;
            case TeamActions.SendBack when m.Task is { } n: engine.SendBack(m.Run, n, m.Text ?? ""); break;
            case TeamActions.AutoAccept: engine.SetAutoAccept(m.Run, on: true); break;
            case TeamActions.NoAutoAccept: engine.SetAutoAccept(m.Run, on: false); break;
            case TeamActions.AllowEverything: engine.SetAllowEverything(m.Run, on: true); break;
            case TeamActions.NoAllowEverything: engine.SetAllowEverything(m.Run, on: false); break;
            case TeamActions.UndoAccept when m.Task is { } n: engine.UndoAccept(m.Run, n); break;
            case TeamActions.UndoMergeCommit: engine.UndoMergeCommit(m.Run); break;
            default: throw new TeamRuleException($"Unknown action {m.Action}.");
        }
    }

    /// <summary>A step that broke a team rule (a stale message, a run gone) is dropped: nothing changed.</summary>
    private static void Guarded(Action step)
    {
        try
        {
            step();
        }
        catch (TeamRuleException)
        {
        }
    }
}
