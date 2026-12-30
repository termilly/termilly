// The page's own model, for the type checker (jsconfig.json): workspaces, their layout trees, terminals (tabs) and tags.
// store.js holds them (state); what the host sends is in host.d.ts, the messages in js/protocol.js.

/** One tab (one terminal) in a layout. */
interface LeafNode {
  kind: 'leaf';
  tabId: string;
}

/** Two parts side by side (row) or one above the other (column); `ratio` is the first part's share. */
interface SplitNode {
  kind: 'split';
  dir: 'row' | 'column';
  ratio: number;
  a: LayoutNode;
  b: LayoutNode;
}

/** Two or more tabs in one place, one shown (`active`: its tab id). */
interface TabsNode {
  kind: 'tabs';
  items: LeafNode[];
  active: string;
}

/** The change preview's pane (js/preview.js): not a tab, never saved. */
interface PreviewNode {
  kind: 'preview';
}

/** A node of a workspace's layout tree. Trees hold only plain data, so they're saved as they are. */
type LayoutNode = LeafNode | SplitNode | TabsNode | PreviewNode;

/** A file or picture attached to a task: the host keeps it (TaskFiles.cs) under its name, with its size in bytes. */
interface TaskFile {
  name: string;
  size: number;
  /** How many lines of text it is, when it was made from text (a terminal's output, a long paste). */
  lines?: number;
  /** The agent that attached it when it finished, for Review; the user otherwise. */
  by?: string;
}

/** Something that happened to a task (js/todohistory.js): when, what (EVENT), who did it when not the user, and a word about it. */
interface TaskEvent {
  at: number;
  what: string;
  by?: string;
  /** The file attached, the terminal its output came from, or the issue made. */
  name?: string;
}

/** An agent that reviews a task's work, and what it looks at first ('' for everything); model and effort empty for its own. */
interface PlanReviewer {
  agent: string;
  model: string;
  effort: string;
  /** The team member it is (Settings › Teams › Team members). */
  member?: string;
  /** What that member was told besides its task, when the run started. */
  rules?: string;
  /** What it looked at first, from before reviewers were members. */
  focus?: string;
}

/** What Implement's window adds to a plan (js/todoplan.js); each left out runs as Implement always did. */
interface PlanMore {
  /** The model and effort of the agent doing the work; its own when empty. */
  model?: string;
  effort?: string;
  /** The team member doing the work, and what it was told besides its task when the run started. */
  member?: string;
  rules?: string;
  /** The reviewers in full, with several of one agent or the one doing the work among them; the plan's `reviewers` are their kinds. */
  crew?: PlanReviewer[];
  /** One reviewer agreeing is enough. */
  oneIsEnough?: boolean;
  /** What it may do without asking (js/todoplan.js ALLOW). */
  allow?: string;
  /** A command that has to pass before anyone reviews the work. */
  check?: string;
  /** What becomes of the changes (js/todoplan.js FINISH). */
  finish?: string;
  /** A pull request goes into this branch. */
  base?: string;
  /** The branch of the worktree made for it, where all the changes are its own: only there are they committed. */
  ownBranch?: string;
  /** What the user added for the agent, and what of the task it gets (js/todoplan.js GETS); all of it when left out. */
  note?: string;
  gets?: string[];
}

/** A task in a To do list (js/todo.js). Tags are To do's own; an issue is one made from it on GitHub. */
interface TodoTask {
  id: string;
  text: string;
  details?: string;
  tags?: string[];
  done?: boolean;
  created: number;
  issue?: { repo: string; number: number; url: string };
  /** In progress or Review; a task with neither is Open, or Done with `done`. */
  status?: string;
  /** The terminal working on it (Implement). */
  terminal?: string;
  /** Its run out of sight (Implement, Out of sight): the hidden shell's id. */
  run?: string;
  /**
   * Where Implement did the work, kept through In progress and Review for Review's Git changes: the folder (on the SSH host
   * when server), and the terminal it ran in, if any.
   */
  workedIn?: { folder: string; terminal?: string; server?: boolean };
  /** What Implement was started with (js/todoplan.js): the agent doing the work, the agents reviewing it, the rounds and how it runs. */
  plan?: { by: string; reviewers: string[]; rounds: number; run: string } & PlanMore;
  /** What its agents are at while it's In progress: working, checking, reviewing or fixing (STAGE), in which round, how many findings are being fixed, and whether they're the check's. */
  stage?: { what: string; round: number; count?: number | null; check?: boolean };
  /**
   * What the agent that finished it said, and who; with reviewers, what each said in the last round, how many rounds it took,
   * the rounds that found something, whether they agreed, the terminal the work was done in, and the silent agent's session
   * (one more round goes on from it).
   */
  review?: {
    summary: string; by: string; kind?: string;
    reviews?: { kind: string; agrees: boolean; count: number | null; text: string; focus?: string }[];
    rounds?: number; earlier?: { round: number; found: number }[]; agreed?: boolean; terminal?: string; session?: string;
  };
  /** What its run out of sight asks the user for and waits on (js/todoask.js): what the tool would do, and with what. */
  ask?: { verb: string; what: string };
  /** The files and pictures attached to it. */
  files?: TaskFile[];
  /** What happened to it, oldest first. */
  history?: TaskEvent[];
  /** The terminal whose output it was made from, and what it was called then. */
  from?: { tab: string; title: string };
}

/** A note pinned to a terminal, a host or a workspace (js/notes.js). */
interface Note {
  text: string;
  pinned?: boolean;
}

/** A workspace's own background: BACKGROUND.workspaceKind, with its gradient's name or picture's file. */
/** The name of what an agent's session works on: its first prompt's first words (js/taskname.js). */
interface TaskName {
  /** The session it names, or null when the agent didn't say. */
  session: string | null;
  name: string;
}

interface WorkspaceBackground {
  kind: string;
  gradient?: string;
  picture?: string;
}

interface Workspace {
  id: string;
  name: string;
  /** An agent team run's: its shown terminals, or those hidden (js/teamterminals.js). */
  team?: { run: string, shown: boolean };
  color: string;
  /** Its folder: where its terminals start. */
  cwd: string | null;
  /** Where its new agents work (js/worksinrules.js WORKS_IN): this folder, or each in a worktree of its own. None: this folder. */
  agentsWorkIn?: string;
  /** The branch its agents' worktrees start from; none: the one its folder has checked out. */
  worktreesFrom?: string | null;
  /** The agent that reviews a worker's branch before its report goes on, when start_worker names none (js/workerreview.js); none: no review. */
  reviewWorkers?: string;
  /** Agents' worktrees set aside from their done card: their terminals closed, the worktrees kept (js/worktreeaside.js). */
  setAside?: import('../wwwroot/js/worktreeaside.js').SetAside[];
  focusId: string | null;
  root: LayoutNode | null;
  note?: Note | null;
  tasks?: TodoTask[];
  /** The rev of the host's copy of its list this one has (TodoLists.cs). */
  tasksRev?: number;
  /** Its own snippets (js/snippets.js). */
  snippets?: SnippetSetting[];
  /** Folded in the sidebar. */
  collapsed?: boolean;
  /** Its view (js/workspaceview.js WORKSPACE_VIEW): Focus and Agentic show one terminal at a time; none: Tiles. */
  view?: string;
  /** What its chats' agents did, oldest first, for Agentic's time line (js/workspacenews.js). */
  news?: import('../wwwroot/js/agenticrules.js').News[];
  /** Git, To do and Notepad pages sent here (js/workspacetools.js), the one the user is in, and the room they share with the terminals in Tiles. */
  tools?: import('../wwwroot/js/workspacetooltypes.js').WorkspaceTool[];
  toolFront?: string;
  toolShare?: { dir: string, ratio: number };
  /** Where "Copy to" last copied from here (js/copyto.js): the terminal picked, and the folder picked in each. */
  copyTo?: { tab: string | null; dirs: Record<string, string> };
  /** Its own background (js/backgrounds.js): none means the window's (Settings › Appearance › Background). */
  background?: WorkspaceBackground;
  /** Another Termilly computer's terminals open here (js/remotepc.js): its id. Not listed with this PC's; never saved. */
  remote?: string;
  /** That computer's workspace this one was opened for from its row (js/remotepc.js): where its empty page opens terminals there. */
  remoteWs?: string;
  /** A tmux window shown as this workspace (js/tmux.js); never saved. */
  tmux?: { client: string; window: string };
  /** Saved by older versions, which could stack a workspace's terminals; read once, then dropped (store.js). */
  stacked?: boolean;
}

/** A tag: its name, and its colour (#rrggbb). */
interface Tag {
  name: string;
  color: string;
}

/** What a terminal's agent is doing, from its hooks, `claude agents`, or an alert (main.js, store.js). */
interface AgentInfo {
  /** One of AGENT_STATE (js/constants.js). */
  state: string;
  /** One of AGENT_SOURCE. */
  source?: string;
  /** What an agent that speaks for itself said last (PROGRAM_STATE, js/programstatus.js). */
  reported?: string;
  event?: string | null;
  tool?: string | null;
  /** What the tool works on: a command, a file or a pattern (PreToolUse). */
  target?: string | null;
  message?: string | null;
  /** The whole last reply when message is cut (Stop): the notification center opens it. */
  reply?: string | null;
  reason?: string | null;
  session?: string | null;
  at: number;
  /** While it needs input: when it began asking, kept through the reports that follow (js/inboxanswered.js askedSince). */
  askedAt?: number | null;
  /** The shell command it asks the user to allow, exactly as its hook passed it, while it asks (js/inboxanswered.js askedCommand). */
  asked?: string | null;
  /** The sidebar's activity line (js/agentline.js). */
  line?: string | null;
  /** The session has had a turn, so there's a conversation to resume (js/hibernate.js). */
  hadTurn?: boolean;
  /** The session is new and has had no turn: there's nothing to resume after a restart (js/agentsession.js). */
  unused?: boolean;
  /** The folder its session belongs to (SessionStart), where it resumes after a restart (js/snapshot.js). */
  folder?: string | null;
  /** Its news arrived out of sight and hasn't been looked at (store.js agentChanged). */
  unread?: boolean;
  /** Its turn ended while background tasks ran: "done" waits for them (store.js tasksEnded). */
  heldDone?: boolean;
  /** Its finish isn't news yet: it goes on by itself with what it waits for, or its starter hears it (js/newsheld.js). */
  newsHeld?: boolean;
  /** When a finish that was held became news. */
  newsAt?: number;
  /** Typing answered its bell (js/inboxanswered.js afterInput): its Needs you row goes, though it's idle. */
  replied?: boolean;
  /** Which agent it is: one of AGENT_KIND (Claude Code when not said). */
  kind?: string;
  /** It reports through the terminal (a server, WSL), not on this PC: it may be signed in to another account. */
  remote?: boolean;
}

/** A terminal's pane: its element, header and body, and xterm with its fit add-on (js/panes.js, js/terminals.js). */
interface TabView {
  el: HTMLElement;
  body: HTMLElement;
  header: HTMLElement;
  /** The bar under the terminal (js/statusbar.js): its agent's session, files changed, the git branch. */
  status?: HTMLElement;
  term: any;
  fit: any;
}

/**
 * A terminal. Its own fields come first: what it is (saved with the workspaces, see store.js serialize) and how its
 * shell is doing. A feature's state is a group of its own, made and written by that feature's module alone (others
 * read it, or call the module); a group is missing until the module first needs it.
 */
/** A remote terminal's offer to take this pane's size (js/phone.js drawWho): its label's text and what Fit here does. */
interface FitHere {
  text: string;
  run: () => void;
}

/** A worker: an agent another agent started for part of its job (js/workerrules.js). */
interface WorkerInfo {
  /** The terminal of the agent that started it. */
  parent: string;
  agent: string;
  /** Its job in a few words. */
  job: string;
  /** WORKER_STATE. */
  state: string;
  /** Whether its agent has begun a turn, and whether one is open now. */
  started: boolean;
  turnOpen: boolean;
  /** What it reported, and what it asks its starter. */
  report: string | null;
  question: string | null;
  /** Its report goes to the done card's review (js/worktreereview.js), not to its starter's agent, which nobody asks. */
  toCard?: boolean;
  /** The agent that reviews its branch before its report goes on (js/workerreview.js), how often notes went back to it, and what the last review found. */
  review?: string | null;
  rounds?: number;
  reviewed?: string | null;
  /** Its agent quit while its branch was in review: the report goes on, and nobody fixes notes. */
  gone?: boolean;
}

/** A prompt of a chat's that opened a new agent in a worktree (js/sentprompts.js). */
interface SentPrompt {
  /** The new agent's terminal, and what is kept of it for once that's closed: its name, branch and conversation. */
  id: string;
  prompt: string;
  at: number;
  /** One of AGENT_KIND. */
  agent: string;
  name: string;
  branch: string;
  session?: string;
  /** Its worktree's folder, where that conversation goes on. */
  folder?: string;
  /** The branch it started from, and what it was given to know. */
  base?: string;
  knows?: string;
  /** It never got the prompt. */
  failed?: boolean;
  /** Not a prompt: a copy of the chat, or its work handed over (HOW, js/handoverrules.js); prompt then says so. */
  how?: string;
  /** Its work was merged from its done card, and whether the agent here was told. */
  merged?: { commit: string, base: string, commits: number };
  told?: boolean;
  /** Pinned beside its chat in Focus: the side, and its place there from the top (js/pinnedprompts.js). */
  pinned?: { side: import('../wwwroot/js/focussiderules.js').Side, place: number };
}

interface Tab {
  id: string;
  /** The workspace it's in. */
  wsId: string;
  /** An agent team member's terminal: its run and member (js/teamterminals.js). */
  team?: { run: string, member: string };
  /** A worker's terminal: the agent that started it, its job and where it stands (js/workers.js). */
  worker?: WorkerInfo;
  /** Its workers are folded under its row in the list (js/workerrows.js). */
  workersFolded?: boolean;
  /** The shell profile it runs. */
  profile: string;
  /** Its own name; null shows the shell's. */
  name: string | null;
  tags: string[];
  /** Nothing of it is kept in history. */
  noHistory: boolean;
  note?: Note | null;
  tasks?: TodoTask[];
  /** The rev of the host's copy of its list this one has (TodoLists.cs). */
  tasksRev?: number;
  /** Its agent's background tasks, running and just ended (js/backgroundtasks.js). */
  shellTasks?: TaskView[];
  /** Its subagents and background tasks are listed under its row in the sidebar (js/backgroundmark.js). */
  tasksOpen?: boolean;
  /** The folder it was opened in (a layout's, the API's). */
  startCwd?: string | null;
  /** A layout's variables for its shell. */
  env?: Record<string, string> | null;
  /** A layout's command for its first prompt. */
  startCommand?: string | null;
  /** The git worktree it was made for (js/worktree.js). */
  worktree?: { repo: string; path: string; branch: string; copied?: number;
    /** The branch it started from and is held against; none: the one the repository's folder is on. */
    base?: string | null;
    /** Made when the terminal opened: its branch has a placeholder's name until the first prompt names it. */
    unnamed?: boolean;
    /** Its branch has the first words of the prompt it was made for, until its agent names the task (js/worktreeopen.js). */
    firstWords?: boolean;
    /** The To do tasks its prompts were given with {{todo}}: a merge finishes them (js/worktreetasks.js). */
    tasks?: string[]; merged?: import('../wwwroot/js/worktreedonerules.js').Merged | null; requestEnd?: import('../wwwroot/js/worktreerequestrules.js').RequestEnd | null;
    ask?: import('../wwwroot/js/worktreeaskrules.js').WorkAsk | null;
    /** What its agent said last, in short (js/childsummary.js). */
    said?: string } | null;
  /** Termilly starts its next agent on a prompt of its own, so that one gets no guides besides; its session once it asked. */
  briefed?: boolean | string | null;
  /** Whether agents had Termilly's hooks when its shell started. */
  hooksOn?: boolean;
  /** Whether agents may read it, when its menu says (js/together.js). */
  agentRead?: boolean;
  /** The terminal whose agent or script opened this one (the API's open): it may read it and type into it (js/together.js). */
  openedBy?: string;
  /** The chat whose prompt opened this terminal (js/sentprompts.js): its terminal, name and branch then, when this one's own chat starts, and what it was given to know. Its agent has no say over this one. */
  startedFrom?: { parent: string, name: string, branch: string, at: number, knows: string, session?: string,
    /** A copy of that chat, or one its work was handed to (HOW, js/handoverrules.js); none: started on a prompt. */
    how?: string;
    /** The conversation handed over, as far as it went then: read_handover reads it. */
    talk?: import('../wwwroot/js/chatsummary.js').Talk & { turns: number } };
  /** Reopened from Recently closed: who started it the first time (js/closedorigin.js). */
  startedBy?: import('../wwwroot/js/closedorigin.js').StartedBy | null;
  /** The same: the terminals it was before (js/closedorigin.js terminalsOf). */
  wasTerminals?: string[];
  /** Another agent takes the place of the one here (js/handover.js): both, whether that one is being told of the work, the conversation that goes along, and what a restart meanwhile brings back. */
  handing?: { here: string, to: string, giving?: boolean, talk: import('../wwwroot/js/chatsummary.js').Talk | null, handed: Tab['handed'], env: Tab['env'] } | null;
  /** The agent here was just given another one's work, and hasn't answered yet (js/handover.js). */
  takingOver?: boolean;
  /** Only for saving until the receiving agent has a resumable conversation. */
  handoverRecovery?: Tab['handing'];
  /** The conversations the agents before had in this chat, oldest first, and the session they stand over once it's known (js/chatearlier.js). */
  handed?: { talks: import('../wwwroot/js/chatearlier.js').HandedTalk[], session: string | null } | null;
  /** The prompts of its chat that went to new agents, oldest first (js/sentprompts.js). */
  sentPrompts?: SentPrompt[];
  /** Whether agents may type into it (js/together.js). */
  agentType?: boolean;
  /** The paired device that opened or closed it, for the trace here (js/phonemanage.js). */
  openedBy?: string;
  closedBy?: string;
  /** Brought back from the saved workspaces at start. */
  restored?: boolean;
  /** It wants attention (the amber dot; js/panes.js). */
  attention: boolean;
  startedAt: number;
  view: TabView | null;
  /** The folder its shell reported (OSC 7; js/terminals.js). */
  cwd?: string | null;
  /** The folder it was in when last saved. */
  lastCwd?: string | null;
  /** The folder its shell on a server is in (js/remotecwd.js). */
  remoteCwd?: string | null;
  /** Its shell marks prompts and commands (OSC 133; js/terminals.js). */
  shellMarks?: boolean;
  /** A marked command is running (js/terminals.js). */
  command?: { startedAt: number } | null;
  /** The command running now, as js/commands.js read it. */
  running?: import('../wwwroot/js/commands.js').CommandRun | null;
  /** The last finished command (js/commands.js). */
  lastCommand?: import('../wwwroot/js/commands.js').CommandRun | null;
  /** The program its shell runs, as the host saw (js/terminals.js). */
  busy?: string | null;
  /** The same, when it's an interactive one (ssh, vim). */
  interactive?: string | null;
  /** Progress a program reported (OSC 9;4). */
  progress?: { state: number; percent: number } | null;
  /** Output until then isn't news (js/outputquiet.js). */
  quietUntil?: number;
  /** A starting shell, quiet until its first prompt: waiting for its first output, then for the prompt (js/outputquiet.js). */
  starting?: string;
  /** How many replays of a kept shell's missed output xterm is still drawing: old news, not answered (js/main.js). */
  replaying?: number;
  /** Its shell ended (and it waits for a key to start again). */
  exited?: boolean;
  /** Termilly ended its shell and closes it once its worktree is removed (js/worktree.js): what is said of it meanwhile changes nothing. Never saved. */
  ending?: boolean;
  agent?: AgentInfo | null;
  /** How many turns (prompts taken) its agent has started, for waits on them (js/agentturns.js). */
  agentTurns?: number;
  /** How many reports its agent has made, and its last answer with the turn it ended (js/agentturns.js). */
  agentReports?: number;
  agentReply?: { turn: number; text: string | null };
  /** Its agent asks something as it starts, before its first report (js/startasks.js). Never saved. */
  startAsks?: boolean;
  /** An agent has run in it. */
  agentSeen?: boolean;
  /** How much of its agent the Chat view shows instead of the terminal, true being Tools from before Custom took its place (js/agentview.js); kept across restarts. */
  compactView?: boolean | 'minimal' | 'messages' | 'detailed' | 'custom';
  /** What stands beside its chat in Focus, once the user put something there (js/focussidelayout.js); kept across restarts. */
  chatSides?: ChatSides;
  /** It shows the time each line arrived, left of its output (js/lineinfo.js); kept across restarts. */
  lineTimes?: boolean;
  /** It shows each line's number, left of its output (js/lineinfo.js); kept across restarts. */
  lineNumbers?: boolean;
  /** Its news goes to the notification center even while it's in focus (js/inbox.js); kept across restarts. */
  alwaysNotify?: boolean;
  /** Its agent runs every command without asking (js/alloweverything.js); kept across restarts, gone with the terminal. */
  allowEverything?: boolean;
  /**
   * What its agent's last sessions work on, the newest last: the running one's is its name while the user gave it none
   * (js/taskname.js); kept across restarts.
   */
  taskNames?: TaskName[];
  /** It isn't named by its task, whatever Settings say (js/taskname.js); kept across restarts. */
  taskNameOff?: boolean;
  /** Its worktree is being made and set up: its shell starts once this settles (js/worktreeopen.js). Never saved. */
  placing?: Promise<unknown> | null;
  /** Where its new agent will work, picked beside its box: this folder or a worktree of its own (js/worksin.js). */
  worksIn?: string;
  /** Set aside (js/panes.js setAsideTab): out of the layout, listed under its workspace until brought back; when. */
  setAside?: number;
  /** Hidden, but shown in Focus while the user is in it (js/panes.js): it hides again as they leave it. */
  peeked?: boolean;
  /** Its compact view's lines and elements (js/compact.js). */
  compact?: import('../wwwroot/js/compact.js').CompactState;
  /** The Claude Code sessions it ran, oldest first, for My prompts (js/myprompts.js). */
  agentSessions?: string[];
  /**
   * Another Termilly computer's terminal, as Copy to lists it (js/remotepc.js fileTargets): the computer, where its
   * files are there (its own disk, or an SSH host it reaches), and the folder its shell is in.
   */
  pcFiles?: { pcId: string; pc: string; machine: string; place: string; root: string; caseless: boolean; cwd: string };
  /** When My prompts was last cleared: prompts from before it are hidden (js/myprompts.js). Nothing is deleted. */
  promptsClearedAt?: number | null;
  /** When its Replies and its Tool calls were last cleared, each on its own (by AgentStepKind): older ones are hidden. */
  stepsClearedAt?: Record<string, number>;
  /** The last agent session resumed in it (js/terminals.js prepareStart): a conversation, with or without a turn since. */
  resumedSession?: string | null;
  /** The session resuming in it, until its agent says which it runs (agent.session) or ends: its task's name shows meanwhile (store.js). */
  resumingSession?: string | null;
  /** Its agent was ended, to resume (js/hibernate.js). */
  hibernated?: { session: string; at: number; folder?: string | null; kind?: string } | null;
  /**
   * A terminal without a shell of its own: a tmux pane (js/tmux.js; client is its tmux client), or another Termilly
   * computer's terminal (js/remotepc.js; client is the computer). icon: what that computer says runs in it (its
   * shell's icon, or claude while Claude Code runs there), for its badge here. prompts: that computer lets this one
   * open its Prompt history (Settings › Remote › Prompt history there) and Claude Code has run in it. chat: the agent running in
   * it, for its Chat view here (js/chatagent.js). lost: its connection there is gone (js/remotepc.js).
   */
  virtual?: { kind: 'tmux' | 'pc'; client: string; pane: string; cols: number; rows: number; icon?: string | null; prompts?: boolean; chat?: import('../wwwroot/js/phonechat.js').ChatAgent | null; lost?: boolean } | null;
  /** An SSH connection that dropped, reconnecting (js/reconnect.js). */
  reconnect?: import('../wwwroot/js/reconnect.js').Reconnecting | null;
  /** A status set through the API (js/api.js). */
  status?: string | null;
  /** The files Claude changed in it (js/changes.js). */
  changes?: import('../wwwroot/js/changes.js').ChangedFile[];
  /** The Claude account a server's or WSL's Claude in it runs on, as it said when its session started (js/plan.js). */
  account?: import('../wwwroot/js/planchoice.js').Account | null;
  /** What its agent's session has cost, as Claude reported (js/cost.js). */
  cost?: { usd: number; durationMs: number | null; session: string | null } | null;
  /** Each session's last cost total in it, so the day's totals add only what each grew by (js/sessioncost.js). */
  costSeen?: Record<string, number>;
  /** The last notification sent for it (js/notify.js). */
  notified?: string | null;
  /** The last news sent to the phones for it (js/notify.js). */
  phoneAlerted?: string | null;
  /** A task it finished alerted the phones by name, so its own "Finished" doesn't follow. */
  taskAlerted?: boolean;
  /** The size a phone showing it asked for; it keeps that size until no phone shows it (js/phone.js). */
  phoneSize?: { cols: number, rows: number, tallest?: number } | null;
  /**
   * True while its pane is in a window of its own (js/panes.js detachTab): it keeps its place in the layout, which
   * is drawn without it until it comes back.
   */
  detached?: boolean;
  /**
   * Restored from a run where it was in a window of its own: it opens in one again once the page is up (panes.js
   * reopenWindows), where it was.
   */
  windowed?: boolean;
  /** The WSL distribution its shell said it runs in (js/remotehost.js), for the Files panel. */
  wslDistro?: string | null;
  /** Who gives it that size: a phone or another computer, as its label says (js/phone.js showAtSize). */
  sizedBy?: { label: string, computer: boolean } | null;
  /** That size is another computer's: Take back shows (js/phone.js). */
  takeBack?: boolean;
  /** A remote terminal drawn at its computer's size: what its label says while shrunk, and Fit here (js/remotepc.js). */
  fitHere?: FitHere | null;
  /** Who has it open: the paired phones' and computers' names (js/phone.js). */
  viewers?: string[];
  /** Its agent is starting (fresh), or its session (Claude Code, Codex: kind) resuming after a restart, until it runs (js/resuming.js). */
  resuming?: { session: string | null; kind: string; command: string | null; retried: boolean; timer: number; prompted?: boolean; early?: boolean; fresh?: boolean } | null;
  /** What it brings back and types as its shell starts (js/terminals.js). */
  start?: import('../wwwroot/js/terminals.js').ShellStart;
  /** js/terminals.js's timers for its shell. */
  shell?: import('../wwwroot/js/terminals.js').ShellTimers;
  /** Its prompts, typed input and last commands (js/commands.js). */
  commands?: import('../wwwroot/js/commands.js').CommandsState;
  /** Where the trigger scan has got to (js/triggers.js). */
  scan?: import('../wwwroot/js/triggers.js').TriggerScan;
  /** Its one-off alerts (js/triggers.js). */
  alerts?: import('../wwwroot/js/triggers.js').OneOffAlerts;
  /** Its agent's subagents (js/subagents.js). */
  subagents?: import('../wwwroot/js/subagents.js').Subagents;
  /** Its finished subagents and tasks the task viewer lists till cleared, by key (js/tasklist.js). */
  taskHistory?: Map<string, import('../wwwroot/js/tasklist.js').TaskItem>;
  /** Finished ones cleared from that list while the host still lists them. */
  taskCleared?: Set<string>;
  /** The keys of the ones its task viewer shows, one per part (js/taskviewer.js). */
  taskShown?: Set<string>;
  /** The keys of its subagents and tasks in windows of their own (js/taskwindow.js). */
  taskWindows?: Set<string>;
  /** Claude's usage and context figures (js/claudeusage.js). */
  claude?: import('../wwwroot/js/claudeusage.js').ClaudeFigures;
  /** Other terminals' agents using it (js/together.js). */
  access?: import('../wwwroot/js/together.js').Access;
  /** What a server's Termilly integration reported (js/remotehost.js). */
  remote?: import('../wwwroot/js/remotehost.js').RemoteState;
  /** A serial port's view (js/serial.js). */
  serial?: import('../wwwroot/js/serial.js').SerialView;
}

/** When a schedule runs (js/schedulerules.js). */
interface ScheduleWhen {
  kind: string;
  /** "20:00", for a time. */
  at: string;
  /** Date's day numbers; none means every day. */
  days: number[];
  every: number;
  unit: string;
  /** Hours "every" keeps within: "9:00", or empty. */
  from: string;
  to: string;
}

/** A command or snippet that runs on time (js/schedules.js). */
interface Schedule {
  id: string;
  name: string;
  on: boolean;
  what: string;
  command: string;
  /** A snippet's name: it runs as it is at the time. */
  snippet: string;
  /** The snippet's placeholders, by name; one left out runs with its default (js/snippets.js missingValues). */
  values?: Record<string, string>;
  /** What an agent is asked (js/agentcli.js). */
  prompt: string;
  /** An agent may change files; by default it only reads. */
  allowChanges: boolean;
  /** With allowChanges, an agent may also do anything else without asking: any command, any tool. */
  allowAll?: boolean;
  /** Which agent runs the prompt (AGENT_KIND); Claude Code when not said. */
  agent?: string;
  /** The agents that review what it did, out of sight (js/schedulereview.js); none when not said. */
  reviewers?: string[];
  /** The most review rounds it gets (js/todoplan.js ROUNDS). */
  rounds?: number;
  /** An agent's reply goes in the notification. */
  replyInNotice: boolean;
  /** Each run's report goes to the top of a Notepad page, by its name (js/schedulesave.js). */
  toNotepad: boolean;
  notepadPage: string;
  /** And to a file: {date}, {time} and {name} are filled in. */
  toFile: boolean;
  file: string;
  where: string;
  profile: string | null;
  cwd: string;
  wsId: string | null;
  /** A terminal's name, or a #tag. */
  terminal: string;
  after: string;
  busy: string;
  closed: string;
  when: ScheduleWhen;
  missed: string;
  limitMinutes: number;
  notify: string;
  phone: boolean;
  keepDays: number;
  nextAt: number | null;
}

/** What stands left and right of a chat in Focus, top to bottom, by item (js/focussiderules.js): how each shows when not as usual, the Notepad page picked, and what an item leaves out. */
interface ChatSides {
  left: string[];
  right: string[];
  forms: Record<string, string>;
  page?: string;
  off?: Record<string, string[]>;
  /** The parts of Activity that are only their heading, and whether the answer's parts in its time line are away. */
  folded?: readonly string[];
}

/** The workspaces' bar and the small bars in Agentic (js/agenticbarrules.js): where and how the bar shows, whether it's only a small bar (shut), taken off (gone), or under the items at its side; its place and size once dragged; the items that are small bars and those taken off in Agentic alone; the workspaces taken off the bar; and whether the sidebar shows too. */
interface AgenticBar {
  place: string;
  look: string;
  align: string;
  shut: boolean;
  gone: boolean;
  under: boolean;
  sidebar: boolean;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  items?: string[];
  /** The small bars docked in the chat's title bar. */
  titled: string[];
  /** Where the floating small bars are over the chat, by their items. */
  spots: Readonly<Record<string, { x: number, y: number }>>;
  off: string[];
  hidden: string[];
}

/** A schedule's run. Its output is kept by the app, encrypted (Features/Schedules.cs). */
interface ScheduleRunRecord {
  id: string;
  scheduleId: string;
  name: string;
  at: number;
  ms: number;
  status: string;
  code: number | null;
  summary: string;
  /** What an agent's run cost, as it said. */
  costUsd?: number | null;
  /** The file its report was saved to, or why it couldn't be. */
  file?: string | null;
  fileError?: string | null;
}

interface SchedulesState {
  open: boolean;
  list: Schedule[];
  runs: ScheduleRunRecord[];
  /** The command and prompt boxes' heights as the user dragged them, in pixels, by the box's name (js/scheduleboxsize.js). */
  boxHeights: Record<string, number>;
}

/** A run going on: its record, its schedule, and its terminal if it has one. */
interface ActiveScheduleRun {
  run: ScheduleRunRecord;
  schedule: Schedule;
  tab?: Tab | null;
  command: string;
}
