namespace Termilly.Shared;

/// <summary>
/// Termilly's API over its pipe (Termilly.Agent/Api.cs is the client, Desktop's Features/PageApi.cs answers): one
/// request line { v, api, ...arguments }, one reply line { ok, result } or { ok: false, error }.
/// </summary>
internal static class ApiMethods
{
    public const string List = "list";
    public const string State = "state";
    public const string Status = "status";
    public const string Open = "open";
    public const string Send = "send";
    public const string Snippets = "snippets";
    public const string Snippet = "snippet";
    public const string Read = "read";
    public const string Wait = "wait";
    /// <summary>
    /// Types a line into a terminal and waits for what it brings: the agent there ends the turn it starts, or the command
    /// it runs ends (the MCP server's ask_terminal). It needs both reading and typing allowed.
    /// </summary>
    public const string Ask = "ask";
    public const string History = "history";
    public const string Capabilities = "capabilities";
    /// <summary>Termilly started again while one runs (OpenFolder.cs): that window comes to the front.</summary>
    public const string Activate = "activate";
    /// <summary>To do: the tasks of a terminal's lists, one task, its sub-items ticked, and an agent's finish.</summary>
    public const string Tasks = "tasks";
    public const string Task = "task";
    public const string TaskTick = "task_tick";
    public const string TaskDone = "task_done";
    /// <summary>An agent adds a task to its terminal's list, or its workspace's (the MCP server's add_task).</summary>
    public const string TaskAdd = "task_add";
    /// <summary>An agent changes a task's title, details or tags, or deletes it, when the user asks (edit_task, delete_task).</summary>
    public const string TaskEdit = "task_edit";
    public const string TaskDelete = "task_delete";
    /// <summary>Schedules: listed for any agent; added, edited, deleted, run now and turned on or off only with typing allowed.</summary>
    public const string Schedules = "schedules";
    public const string ScheduleAdd = "schedule_add";
    public const string ScheduleEdit = "schedule_edit";
    public const string ScheduleDelete = "schedule_delete";
    public const string ScheduleRun = "schedule_run";
    public const string ScheduleSet = "schedule_set";
    /// <summary>Notepad: its pages listed and read, a page added, its text written (replaced, or added at its end or top) and renamed.</summary>
    public const string NotepadPages = "notepad_pages";
    public const string NotepadRead = "notepad_read";
    public const string NotepadAdd = "notepad_add";
    public const string NotepadWrite = "notepad_write";
    public const string NotepadRename = "notepad_rename";
    /// <summary>The user's own groups in the sidebar: listed with what they want in each, an item added to one, and one made or deleted.</summary>
    public const string Groups = "groups";
    public const string GroupAdd = "group_add";
    public const string GroupCreate = "group_create";
    public const string GroupDelete = "group_delete";
    /// <summary>
    /// Claude Code working on a task out of sight asks the user for a permission it doesn't have (the MCP server's
    /// ask_permission, its --permission-prompt-tool): it waits for Allow or Deny in the task's row.
    /// </summary>
    public const string TaskAsk = "task_ask";
    /// <summary>
    /// One agent asks another a question (the MCP server's ask_agent): the other runs once out of sight in the asking terminal's
    /// folder, reading only, and its answer comes back. It waits for that answer.
    /// </summary>
    public const string AgentAsk = "agent_ask";
    /// <summary>
    /// An agent asks the user in the notification center (the MCP server's notify_user, Shared/Questions.cs): it waits for
    /// the answer, or for an update only until it's shown.
    /// </summary>
    public const string Notify = "notify";
    /// <summary>The agent stopped waiting for one (Esc, or it quit): its card closes.</summary>
    public const string NotifyCancel = "notify_cancel";
    // Agent teams: what a member calls, answered by the host (Teams/TeamApi.cs).
    public const string TeamBoard = "team_board";
    public const string TeamBrief = "team_brief";
    public const string TeamPlan = "team_plan";
    public const string TeamGoalLine = "team_goal_line";
    public const string TeamReport = "team_report";
    public const string TeamAnswer = "team_answer";
    public const string TeamPass = "team_pass";
    public const string TeamReview = "team_review";
    public const string TeamPost = "team_post";
    public const string TeamDone = "team_done";
    /// <summary>Any agent: the teams there are, and a run started on a goal (the user's typing switch must be on).</summary>
    public const string TeamList = "team_list";
    public const string TeamStart = "team_start";
    public static readonly IReadOnlyList<string> Team = [TeamBoard, TeamBrief, TeamGoalLine, TeamPlan, TeamReport, TeamAnswer, TeamPass, TeamReview, TeamPost, TeamDone, TeamList, TeamStart];

    /// <summary>
    /// Workers (the page's js/workers.js): an agent starts another on part of its job (the user's typing switch must be on);
    /// the worker reports back or asks its starter, which Termilly types to it.
    /// </summary>
    public const string WorkerStart = "worker_start";
    /// <summary>The host's own, for the page: the guides of a terminal's agent (AgentGuides.cs). The pipe refuses it.</summary>
    public const string Guides = "guides";
    public const string WorkerReport = "worker_report";
    public const string WorkerAsk = "worker_ask";
    /// <summary>The conversation an agent took over from another (js/handover.js), in parts: its own terminal's only.</summary>
    public const string HandOverRead = "handover_read";

    /// <summary>The methods that type into a terminal: they need Settings › Agents, and may wait on the user.</summary>
    public static readonly IReadOnlyList<string> Typing = [Send, Snippet, Ask];

    /// <summary>The methods that make something run later or now, or change what runs: they need the same setting as typing.</summary>
    public static readonly IReadOnlyList<string> Scheduling = [ScheduleAdd, ScheduleEdit, ScheduleDelete, ScheduleRun, ScheduleSet];
}

/// <summary>The fields of the API's requests and replies.</summary>
internal static class ApiFields
{
    // Every request and reply.
    public const string Version = HookMessage.Fields.Version;
    public const string Method = "api";
    /// <summary>The terminal that asks, so Termilly can show who read or typed into another one.</summary>
    public const string From = "from";
    public const string Ok = "ok";
    public const string Result = "result";
    public const string Error = "error";

    // Arguments.
    public const string Pane = HookMessage.Fields.Pane;
    public const string Text = "text";
    public const string Enter = "enter";
    public const string Name = "name";
    public const string Vars = "vars";
    public const string Command = "command";
    public const string Argv = "argv";
    public const string Profile = "profile";
    public const string Cwd = HookMessage.Fields.Cwd;
    public const string Workspace = "workspace";
    public const string What = "what";
    public const string Count = "count";
    public const string Until = "until";
    public const string Pattern = "pattern";
    public const string TimeoutSeconds = "timeout_s";
    public const string AfterTurn = "after_turn";
    public const string Query = "query";
    /// <summary>What ask_agent asks the other agent.</summary>
    public const string Question = "question";
    public const string Failed = "failed";
    public const string In = "in";
    public const string Limit = "limit";
    /// <summary>"Open in Termilly": bring the window to the front, and reuse a terminal already in the folder.</summary>
    public const string Activate = ApiMethods.Activate;
    public const string Reuse = "reuse";
    /// <summary>A task: its id, the sub-items ticked (numbers from 1), the step finished, and what the agent did.</summary>
    public const string Task = ApiMethods.Task;
    public const string Tick = "tick";
    public const string Step = "step";
    public const string Summary = "summary";
    /// <summary>A task added: its details, its tags (comma-separated) and which list (terminal or workspace).</summary>
    public const string Details = "details";
    public const string Tags = "tags";
    public const string List = "list";
    /// <summary>A schedule: its id, whether it's on, and for a new one what it runs and when.</summary>
    public const string Schedule = "schedule";
    public const string On = "on";
    public const string Prompt = "prompt";
    public const string Snippet = ApiMethods.Snippet;
    public const string At = "at";
    public const string Every = "every";
    public const string Unit = "unit";
    public const string Days = "days";
    public const string OnStart = "on_start";
    /// <summary>What an agent schedule may do: read_only, change_files or everything. An edit only lowers it.</summary>
    public const string Permissions = "permissions";
    /// <summary>A Notepad page: its id or name, how text is written to it (replace, append or prepend), and whether it's shown.</summary>
    public const string Page = "page";
    public const string Mode = "mode";
    public const string Show = "show";
    /// <summary>A sidebar group by its name, and the addresses an item added to it links to.</summary>
    public const string Group = "group";
    public const string Links = "links";
    /// <summary>What goes in a new group, whether agents add to it unasked, and that a deleted one's items go too.</summary>
    public const string Instructions = "instructions";
    public const string OnTheirOwn = "on_their_own";
    public const string WithItems = "with_items";
    /// <summary>A permission asked for: the run out of sight that asks, and the tool and what it would do with it.</summary>
    public const string Run = "run";
    public const string ToolName = "tool_name";
    public const string Input = "input";
    /// <summary>Where a worker works: here (its starter's folder) or worktree.</summary>
    public const string Where = "where";
    /// <summary>Who reviews a worker's branch before its report goes on, and where its worktree branches from.</summary>
    public const string Review = "review";
    public const string BranchFrom = "branch_from";
    // Agent teams.
    public const string Plan = "plan";
    public const string After = "after";
    public const string Design = "design";
    public const string Who = "who";
    public const string Note = "note";
    /// <summary>propose_plan: the note in two sentences, for the top of the plan.</summary>
    public const string Short = "short";
    public const string DoneWhen = "done_when";
    public const string Files = "files";
    public const string LeftOut = "left_out";
    public const string Questions = "questions";
    public const string Outcome = "state";
    public const string Commit = "commit";
    public const string Number = "number";
    public const string Part = "part";
    public const string Answer = "answer";
    public const string Choices = "choices";
    public const string Recommended = "recommended";
    public const string Verdict = "verdict";
    public const string Findings = "findings";
    public const string To = "to";
    public const string Team = "team";
    public const string Goal = "goal";
    public const string Folder = "folder";
    /// <summary>looks_done: whether the goal is met, a sentence per task (its number and what it says), and what was noticed but left out.</summary>
    public const string Met = "met";
    public const string Says = "says";
    public const string Noticed = "noticed";

    // Results.
    public const string Tasks = ApiMethods.Tasks;
    public const string TaskStatus = "status";
    public const string Id = "id";
    public const string Title = "title";
    public const string Agent = "agent";
    public const string Busy = "busy";
    public const string Queued = "queued";
    public const string AllowInput = "allowInput";
    public const string TimedOut = "timedOut";
    public const string ExitCode = "exitCode";
    public const string Matched = "matched";
    /// <summary>What an agent said last, when a wait for its turn ends with it done.</summary>
    public const string Reply = "reply";
    public const string Lines = "lines";
}

/// <summary>What a request leaves out gets these.</summary>
internal static class ApiDefaults
{
    /// <summary>How many commands history returns.</summary>
    public const int HistoryLimit = 30;
}

/// <summary>The values of read's "what" and wait's "until".</summary>
internal static class ApiReadModes
{
    public const string LastCommand = "last_command";
    public const string Lines = ApiFields.Lines;
    public const string CommandFinished = "command_finished";
    public const string OutputMatches = "output_matches";
    public const string AgentDone = "agent_done";
}
