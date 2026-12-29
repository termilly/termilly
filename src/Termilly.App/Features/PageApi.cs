using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.Json.Nodes;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Platform;
using Termilly.Desktop.Security;
using Termilly.Desktop.Services;
using Termilly.Desktop.Teams;

namespace Termilly.Desktop.Features;

/// <summary>
/// The termilly command's and MCP server's requests (Termilly.Agent/Api.cs): command
/// history is answered here, always redacted; the rest is about terminals, which the page knows, so it's asked
/// (<see cref="AskPageAsync"/>) and its answer returned.
/// </summary>
internal sealed class PageApi(PageChannel page, ISettingsStore settings, IAppWindow window, Vault vault, CommandHistory commands, TeamApi teams) : IMessageHandler
{

    /// <summary>How long the page has to answer, unless the call says otherwise.</summary>
    private static readonly TimeSpan PageWait = TimeSpan.FromSeconds(5);
    /// <summary>Typing may wait on the user (a terminal on production asks first): a little less than the caller waits.</summary>
    private static readonly TimeSpan TypingWait = PipeTimeouts.ApiWaiting - TimeSpan.FromSeconds(5);
    /// <summary>A permission asked for out of sight waits for the user's Allow or Deny: a little less than the caller waits.</summary>
    private static readonly TimeSpan AskingWait = PipeTimeouts.Asking - TimeSpan.FromSeconds(5);
    /// <summary>An agent's question waits for the user's answer: a little less than the caller waits.</summary>
    private static readonly TimeSpan QuestionWait = PipeTimeouts.Question - TimeSpan.FromSeconds(5);

    /// <summary>The methods about terminals, which the page answers.</summary>
    private static readonly string[] PageMethods = [ApiMethods.Tasks, ApiMethods.Task, ApiMethods.TaskTick, ApiMethods.TaskDone, ApiMethods.TaskAdd, ApiMethods.TaskEdit, ApiMethods.TaskDelete, ApiMethods.Schedules, ApiMethods.ScheduleAdd, ApiMethods.ScheduleEdit, ApiMethods.ScheduleDelete, ApiMethods.ScheduleRun, ApiMethods.ScheduleSet, ApiMethods.NotepadPages, ApiMethods.NotepadRead, ApiMethods.NotepadAdd, ApiMethods.NotepadWrite, ApiMethods.NotepadRename, ApiMethods.Groups, ApiMethods.GroupAdd, ApiMethods.GroupCreate, ApiMethods.GroupDelete, ApiMethods.TaskAsk, ApiMethods.List, ApiMethods.State, ApiMethods.Status, ApiMethods.Open, ApiMethods.Send, ApiMethods.Snippets, ApiMethods.Snippet, ApiMethods.Read, ApiMethods.Wait, ApiMethods.Ask, ApiMethods.AgentAsk, ApiMethods.NotifyCancel, ApiMethods.WorkerStart, ApiMethods.WorkerReport, ApiMethods.WorkerAsk, ApiMethods.HandOverRead];
    /// <summary>The methods that return a terminal's output, which is redacted for an agent.</summary>
    private static readonly string[] OutputMethods = [ApiMethods.Read, ApiMethods.Wait, ApiMethods.Ask];

    /// <summary>The page's own call's fields: the method and its arguments.</summary>
    public static class CallFields
    {
        public const string Method = "method";
        public const string Args = "args";
    }

    private readonly ConcurrentDictionary<string, TaskCompletionSource<FromPage.ApiResult>> _calls = new();
    /// <summary>Whether the page has reported in; requests to open a folder before that wait in <see cref="_early"/>.</summary>
    private volatile bool _pageReady;
    private readonly ConcurrentQueue<JsonObject> _early = new();

    public void Register(MessageRouter router) =>
        router.On<FromPage.ApiResult>(m =>
        {
            if (m.RequestId is { } requestId && _calls.TryRemove(requestId, out var waiting))
            {
                waiting.TrySetResult(m);
            }
        });

    /// <summary>The page is up: a folder Termilly was started with opens now, and those handed over while it loaded.</summary>
    public void PageReady()
    {
        _pageReady = true;
        if (window.StartFolder is { } folder)
        {
            // Started with a folder ("Open in Termilly", termilly <folder>): a terminal there, as a running Termilly would open it.
            _ = HandleAsync(new JsonObject { [ApiFields.Method] = ApiMethods.Open, [ApiFields.Cwd] = folder, [ApiFields.Reuse] = true });
        }
        while (_early.TryDequeue(out var early))
        {
            _ = HandleAsync(early);
        }
    }

    /// <summary>Answers one request on a pool thread. Typing into a terminal needs Settings › Agents.</summary>
    public async Task<JsonObject> HandleAsync(JsonObject request)
    {
        var method = request[ApiFields.Method]!.ToString();
        var activate = request[ApiFields.Activate]?.GetValueKind() == JsonValueKind.True;
        var current = settings.Current;
        if (SwitchedOff(method, request, current.Agents.ApiAllowInput) is { } off)
        {
            return No(off);
        }
        switch (method)
        {
            case ApiMethods.Activate:
                // Termilly started again while this one runs (OpenFolder.cs): this window comes to the front.
                window.BringToFront();
                return Ok(null);
            case ApiMethods.Open when !_pageReady && activate:
                // A folder handed over while the page is still loading: opened once it's up.
                _early.Enqueue(request);
                window.BringToFront();
                return Ok(new JsonObject { [ApiFields.Queued] = true });
            case ApiMethods.Capabilities:
                return Ok(new JsonObject { [ApiFields.AllowInput] = current.Agents.ApiAllowInput });
            case ApiMethods.History:
                return vault.IsLocked ? No("History is locked.") : Ok(ApiHistory.Search(commands.List(current.Session.HistoryDays), request));
            case ApiMethods.Notify:
                return await AskUserAsync(request).ConfigureAwait(false);
            case var team when ApiMethods.Team.Contains(team):
                return await TeamAsync(request).ConfigureAwait(false);
            case var asked when PageMethods.Contains(asked):
                try
                {
                    var wait = method == ApiMethods.TaskAsk ? AskingWait : ApiMethods.Typing.Contains(method) || method is ApiMethods.Wait or ApiMethods.AgentAsk or ApiMethods.WorkerStart ? TypingWait : PageWait;
                    var reply = await AskPageAsync(ToPage.Calls.Api, new JsonObject { [CallFields.Method] = method, [CallFields.Args] = request.DeepClone() }, wait).ConfigureAwait(false);
                    if (OutputMethods.Contains(method))
                    {
                        reply = TerminalOutput.ForAgent(reply);
                    }
                    if (method == ApiMethods.Open && activate)
                    {
                        window.BringToFront(); // "Open in Termilly" from the file manager (OpenFolder.cs)
                    }
                    return Ok(reply);
                }
                catch (InvalidOperationException e)
                {
                    return No(e.Message);
                }
            default:
                return No($"Unknown method {method}.");
        }
    }

    /// <summary>Asks the page one of its methods for the host itself; throws without an answer.</summary>
    public Task<JsonNode?> AskMethodAsync(string method, JsonObject args, TimeSpan wait) =>
        AskPageAsync(ToPage.Calls.Api, new JsonObject { [CallFields.Method] = method, [CallFields.Args] = args }, wait);

    /// <summary>A team member's call: the host keeps teams, so it's answered here, on a pool thread.</summary>
    private async Task<JsonObject> TeamAsync(JsonObject request)
    {
        var answered = await Task.Run(() => teams.Handle(request)).ConfigureAwait(false);
        return answered.Error is { } refused ? No(refused) : Ok(answered.Text);
    }

    private static JsonObject Ok(JsonNode? result) => new() { [ApiFields.Ok] = true, [ApiFields.Result] = result };
    private static JsonObject No(string error) => new() { [ApiFields.Ok] = false, [ApiFields.Error] = error };

    /// <summary>
    /// An agent's question (AgentQuestions.cs): refused when it isn't one, else shown in the notification center and
    /// answered there or on a phone. One nobody answers in time closes, and the agent hears it should ask in its terminal.
    /// </summary>
    private async Task<JsonObject> AskUserAsync(JsonObject request)
    {
        var (question, error) = AgentQuestions.Check(request);
        if (question is null)
        {
            return No(error ?? "");
        }
        question[ApiFields.From] = request[ApiFields.From]?.DeepClone();
        try
        {
            var reply = await AskPageAsync(ToPage.Calls.Api, new JsonObject { [CallFields.Method] = ApiMethods.Notify, [CallFields.Args] = question }, QuestionWait).ConfigureAwait(false);
            return Ok(reply as JsonObject ?? QuestionReplies.Unavailable("Termilly gave no answer."));
        }
        catch (InvalidOperationException e)
        {
            await CloseQuestionAsync(question).ConfigureAwait(false);
            return Ok(QuestionReplies.Unavailable(e.Message));
        }
    }

    /// <summary>A question nobody will hear the answer to: its card mustn't stay waiting.</summary>
    private async Task CloseQuestionAsync(JsonObject question)
    {
        try
        {
            var cancel = new JsonObject { [QuestionFields.Id] = question[QuestionFields.Id]!.DeepClone() };
            await AskPageAsync(ToPage.Calls.Api, new JsonObject { [CallFields.Method] = ApiMethods.NotifyCancel, [CallFields.Args] = cancel }).ConfigureAwait(false);
        }
        catch (InvalidOperationException)
        {
            // The window is gone, and the card with it.
        }
    }

    /// <summary>
    /// Why a request is refused while Settings › Agents › Let scripts and agents type is off, or null when it isn't (or the
    /// switch is on): typing into a terminal, making a schedule run, and opening a terminal that runs a command, which is as
    /// good as typing one, whoever asks (an agent's MCP tool or the termilly command its shell runs). Opening a folder
    /// ("Open in Termilly") needs nothing.
    /// </summary>
    internal static string? SwitchedOff(string method, JsonObject request, bool allowInput) => allowInput ? null : method switch
    {
        ApiMethods.Open when RunsCommand(request) => "Opening a terminal that runs a command from scripts and agents is off. Turn it on in Termilly: Settings › Agents › Let scripts and agents type.",
        _ when ApiMethods.Typing.Contains(method) => "Typing into terminals from scripts and agents is off. Turn it on in Termilly: Settings › Agents › Let scripts and agents type.",
        ApiMethods.WorkerStart => "Starting a worker from agents is off. Turn it on in Termilly: Settings › Agents › Let scripts and agents type.",
        ApiMethods.TeamStart => "Starting an agent team from agents is off. Turn it on in Termilly: Settings › Agents › Let scripts and agents type.",
        _ when ApiMethods.Scheduling.Contains(method) => "Adding, changing and running schedules from agents is off. Turn it on in Termilly: Settings › Agents › Let scripts and agents type.",
        _ => null,
    };

    /// <summary>
    /// Whether an open request names a command to run in the new terminal (a command line, or the words after --). Anything
    /// in those fields but nothing or blank text counts, so an odd value can't slip past.
    /// </summary>
    internal static bool RunsCommand(JsonObject request) =>
        request[ApiFields.Command] is { } command && !(command is JsonValue value && value.TryGetValue<string>(out var line) && string.IsNullOrWhiteSpace(line))
        || request[ApiFields.Argv] is { } argv && !(argv is JsonArray words && words.Count == 0);

    /// <summary>
    /// Asks the page and waits for its answer (api:result); throws with its error, or when it doesn't answer.
    /// <paramref name="fields"/> go into the message as they are: { type, requestId, ...fields }.
    /// </summary>
    public async Task<JsonNode?> AskPageAsync(string type, JsonObject fields, TimeSpan? wait = null)
    {
        var requestId = Guid.NewGuid().ToString("N");
        var answer = new TaskCompletionSource<FromPage.ApiResult>(TaskCreationOptions.RunContinuationsAsynchronously);
        _calls[requestId] = answer;
        page.PostJson(new ToPage.PageCall(type, requestId, fields).Json());
        FromPage.ApiResult reply;
        try
        {
            // WaitAsync, not Task.WhenAny with Task.Delay: its timer ends with the answer (CA2027).
            reply = await answer.Task.WaitAsync(wait ?? PageWait).ConfigureAwait(false);
        }
        catch (TimeoutException)
        {
            throw new InvalidOperationException("Termilly's window didn't answer.");
        }
        finally
        {
            _calls.TryRemove(requestId, out _);
        }
        return reply.Error is { Length: > 0 } error
            ? throw new InvalidOperationException(error)
            : reply.Result is { } result ? JsonNode.Parse(result.GetRawText()) : null;
    }
}
