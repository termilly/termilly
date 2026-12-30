// @ts-check
// App state: workspaces, tabs, tags and their layouts, plus persistence and change events.
//
// A workspace owns a binary layout tree (or null when empty). A node is either
//   { kind: 'leaf', tabId }                             - one tab (one terminal)
//   { kind: 'split', dir: 'row'|'column', ratio, a, b } - two children side by side (row) or stacked (column)
//   { kind: 'tabs', items: [leaf, ...], active }        - two or more tabs in one place, one shown (active: its tabId)
// Trees hold only plain data so they serialize as-is; terminal views live on the tab (tab.view).

import { PAGE } from './protocol.js';
import { send, platform, PLATFORM } from './host.js';
import { PROFILE_SOURCE, AGENT_STATE, PROFILE_ICON, AGENT_SOURCE, AGENT_KIND, CLAUDE_TOOL, TASK_STATE } from './constants.js';
import { SUBAGENT_STATE } from './subagentstate.js';
import { debounce } from './util.js';
import { windowInFront } from './windowshown.js';
import { isNewsHeld } from './newsheld.js';
import { agentKind, agentOfProgram, agentOfCommand, AGENTS, AGENT_PROGRAMS } from './agentkinds.js';
import { keepPlaces, keepPins, whenHostCloses } from './windows.js';
import { sourceOf } from './newkinds.js';
import { FRESH_PLACE, TERMINAL_GROUP } from './barplace.js';
import { isFocusView } from './workspaceview.js';
import { comingAgent } from './comingagent.js';
import { withActivity } from './activityjoin.js';
import { restoreTools, savedTools, toolCovers } from './workspacetoolrules.js';

/** The kinds of node in a workspace's layout tree (see the top of this file). */
export const NODE = Object.freeze({ leaf: 'leaf', split: 'split', tabs: 'tabs', preview: 'preview' });

/** Which way a split goes: side by side (row) or one above the other (column). */
export const SPLIT = Object.freeze({ row: 'row', column: 'column' });

/** A split's ratio when its two sides are the same size. */
export const SPLIT_EVEN = 0.5;

export const TAG_COLORS = ['#ff7b72', '#f2cc60', '#7ee787', '#79c0ff', '#d2a8ff', '#76e3ea', '#8a8a8a'];
export const WORKSPACE_COLORS = ['#8b7bff', ...TAG_COLORS];
const SUGGESTED_TAGS = [['prod', '#ff7b72'], ['staging', '#f2cc60'], ['dev', '#7ee787']];

/** Short marks drawn in each shell profile's badge. */
export const BADGES = {
  [PROFILE_ICON.powerShell]: 'PS', [PROFILE_ICON.pwsh]: 'PS', [PROFILE_ICON.cmd]: 'C:\\', [PROFILE_ICON.bash]: '$_', [PROFILE_ICON.wsl]: '~$', [PROFILE_ICON.ssh]: '@',
  [PROFILE_ICON.custom]: '>_', [PROFILE_ICON.docker]: 'Dk', [PROFILE_ICON.kubernetes]: 'K8', [PROFILE_ICON.serial]: 'IO',
};
// Where profiles come from and the kinds they are listed under: one list for the + menu and the empty workspace page.
export { PROFILE_SOURCES, sourceOf } from './newkinds.js';

/** AppSettings' groups, as the host names them (Settings/AppSettings.cs; a Desktop test checks they match). */
export const GROUPS = Object.freeze({
  terminal: 'terminal',
  interface: 'interface',
  background: 'background',
  shells: 'shells',
  commands: 'commands',
  notifications: 'notifications',
  session: 'session',
  safety: 'safety',
  ssh: 'ssh',
  agents: 'agents',
  changes: 'changes',
  remote: 'remote',
  phone: 'phone',
  clips: 'clips',
  uiState: 'uiState',
  data: 'data',
});
export const SETTINGS_GROUPS = Object.values(GROUPS);

/**
 * A setting by its path: 'changes.source' (Settings' controls name them so).
 * @param {string} path
 * @returns {any}
 */
export const getSetting = path => {
  const [group, key] = path.split('.');
  return /** @type {Record<string, Record<string, unknown>>} */ (/** @type {unknown} */ (state.settings))[group]?.[key];
};

/**
 * What kind each computer is (js/machines.js), by its id: the kinds picked by hand, and the last each paired one said.
 * @typedef {{ picks: Record<string, string>, seen: Record<string, string> }} MachinesState
 */

/** What a Quick bar button can be (js/quickbar.js). */
export const QUICK_KIND = Object.freeze({ tool: 'tool', profile: 'profile', history: 'history', discovered: 'discovered', layout: 'layout', theme: 'theme', usage: 'usage' });

/**
 * One of the Quick bar's buttons (js/quickbar.js): what it is (QUICK_KIND), which one (a profile's id, a title
 * bar button's key), and for a new terminal the workspace it always opens in.
 * @typedef {{ kind: string, id?: string, ws?: string }} QuickButton
 */
/** @type {Set<unknown>} */
const QUICK_KINDS = new Set(Object.values(QUICK_KIND));
/**
 * What a Quick bar starts with, in order: a new setup's, and one from before the Quick bar (below 1.11.0) as it
 * upgrades. One saved since is the user's and is never filled again.
 */
const NEW_SETUP_QUICK_BAR = [QUICK_KIND.layout, QUICK_KIND.history, QUICK_KIND.theme, QUICK_KIND.discovered];
/** @param {string[]} kinds @returns {QuickButton[]} */
const quickButtons = kinds => kinds.map(kind => ({ kind }));

/**
 * The sidebar: open or closed (then the icon rail, with the workspace its flyout is pinned on, or a line), its width, whether This PC is folded in it, and the
 * groups under its list (js/sidebargroups.js) and the height given them (js/sidebargroupsize.js), which windows are folded there (js/sidebarwindows.js), whether Agentic's time line stands by time (js/agentictimeline.js), and the user's own
 * groups with their items (js/owngroups.js).
 * @typedef {{ open: boolean, line?: boolean, railPinned?: string, width?: number, groupsHeight?: number, localFolded?: boolean, foldedWindows?: string[], agenticByTime?: boolean, groups?: import('./sidebargrouprules.js').SidebarGroups, own?: import('./owngrouprules.js').OwnGroup[] }} SidebarState
 */

/**
 * A Notepad page (js/notepad.js): its name, text, the file it was opened from or saved to, and the text as that file
 * holds it (to tell unsaved changes), whether the file has Windows line ends, and where it was left: scrolled to and
 * the caret (or the selection), to come back there after a restart, and its view switches (js/notepad.js: links, word
 * wrap, line numbers, the caret's line marked, the Markdown toolbar; unset, the Notepad's own or their defaults).
 * Its text is the Markdown source, shown as Source, Split or Rich (mdView, js/notepadviews.js).
 * @typedef {{ id: string, name: string, text: string, path?: string | null, saved?: string | null, crlf?: boolean,
 *   scroll?: number, caret?: number, caretEnd?: number,
 *   links?: boolean, wrap?: boolean, numbers?: boolean, highlight?: boolean, markdown?: boolean, mdView?: string }} NotepadPage
 */
/**
 * The notification center (js/inboxpanel.js) as it was left: open or closed, its width, its tab, the groups folded
 * away (js/inboxgroups.js), and what's kept until cleared: Done and Errors, and the keys cleared (js/inbox.js).
 * @typedef {{ open: boolean, width?: number, folded?: string[], tab?: string,
 *   history?: import('./inboxhistory.js').HistoryRow[], cleared?: string[] }} InboxState
 */
/**
 * The Clipboard panel (js/clipboard.js) as it was left: open or closed, its width, what its search box held, the
 * clips shown in full, and where its list was scrolled.
 * @typedef {{ open: boolean, width?: number, query?: string, expanded?: string[], scroll?: number }} ClipsState
 */
/**
 * The File Explorer (js/filepanel.js) as it was left: open or closed, its width, the terminal it showed, that tree's
 * open folders and where it was scrolled.
 * @typedef {{ open: boolean, width?: number, tabId?: string | null, folders?: string[], scroll?: number }} FilesState
 */
/**
 * To do's panel: open or closed, the list it shows, where it docks, and the SSH hosts' tasks by profile (js/todo.js).
 * Its settings: followSources, it shows the list of the terminal or workspace selected; alwaysNotify, a task's news always reaches the user; allowAll, Silent runs get what they ask for;
 * implementWith (IMPLEMENT_WITH), whether Implement and a task dropped on an agent open Implement's window; when not said, they do.
 * @typedef {{ open: boolean, list?: { kind: string, id: string } | null, width?: number, height?: number, side?: string,
 *   detached?: boolean, hosts?: Record<string, TodoTask[]>, onlyWithTasks?: boolean, tags?: string[], tagColors?: Record<string, string>, showDone?: boolean,
 *   hideActive?: boolean, searchAll?: boolean, followSources?: boolean, alwaysNotify?: boolean, allowAll?: boolean, implementWith?: string,
 *   plan?: Partial<NonNullable<TodoTask['plan']>>, plans?: Record<string, NonNullable<TodoTask['plan']> & { setup?: import('./implementsetup.js').Setup }>,
 *   presets?: import('./implementsetup.js').Preset[], jobs?: import('./implementqueue.js').Job[] }} TodoState presets: Implement's window's
 *   own; jobs: what it started or will start; plan: what
 *   Implement starts with where a list has no choice of its own (Settings › Agents); plans: each list's own, by list
 */

/**
 * The Notepad: open or closed, its pages, the one shown, its width, its text's size (Ctrl+wheel), and the view switches
 * pages had before each had its own.
 * @typedef {{ open: boolean, pages: NotepadPage[], activeId: string | null, width?: number, links?: boolean, wrap?: boolean,
 *   detached?: boolean, numbers?: boolean, highlight?: boolean, fontSize?: number, side?: string, height?: number }} NotepadState
 */

/** A group of the title bar's buttons as saved (js/toolbar.js, js/barplace.js). @typedef {import('./barplace.js').ToolbarState} ToolbarState */

/**
 * Minimal's floating dock (js/dock.js): the edge it floats on (top unless moved), and whether it hides to a line
 * when not in use (on unless turned off).
 * @typedef {{ side?: string, hide?: boolean }} DockState
 */

/**
 * The terminals' title bars: the parts turned off in Minimal (js/panebar.js), what's pinned (js/titlepins.js), whether
 * their menu's middle is hidden (js/tabmenu.js), and whether only the title drags the terminal (js/panegrip.js).
 * @typedef {{ hidden?: string[], pins?: { terminal?: string[], todo?: string[], row?: string[] }, menuFolded?: boolean, titleGrip?: boolean }} PaneBarState
 */

/**
 * A theme plugin's terminal colours (plugins.js), based on Light or Dark.
 * @typedef {{ id: string, name: string, light?: boolean, colors: Record<string, string> }} PluginTheme
 */

/**
 * How a team run's page is folded (js/teamfolds.js): Tasks and Activity open or not; whether a terminal was shown when
 * last looked, and whether each folded by itself for it.
 * @typedef {{ tasks: boolean, activity: boolean, shown: boolean, autoTasks: boolean, autoActivity: boolean }} TeamFold
 */

/** A run's page nobody has folded: Tasks and Activity open, side by side. */
export const TEAM_FOLD_USUAL = Object.freeze(/** @type {TeamFold} */ ({ tasks: true, activity: true, shown: false, autoTasks: false, autoActivity: false }));

export const state = {
  /** @type {Workspace[]} */
  workspaces: [],
  /** Other Termilly computers' terminals open here, a workspace per computer (js/remotepc.js): not listed, never saved. */
  /** @type {Workspace[]} */
  remoteSpaces: [],
  /** Agent team runs' workspaces (js/teamterminals.js): shown on the run's page, never in the sidebar, never saved. */
  /** @type {Workspace[]} */
  teamSpaces: [],
  /** @type {Map<string, Tab>} */
  tabs: new Map(),
  /** @type {Tag[]} */
  tags: [],
  /** @type {string | null} */
  activeId: null,
  /** @type {SidebarState} */
  sidebar: { open: true },
  /** @type {NotepadState} */
  notepad: { open: false, pages: [], activeId: null },
  /** @type {TodoState} */
  todo: { open: false },
  /** @type {ClipsState} */
  clips: { open: false },
  /** @type {InboxState} */
  inbox: { open: false },
  /** @type {FilesState} */
  files: { open: false },
  /** @type {ToolbarState} */
  toolbar: {},
  /** What kind each computer is (js/machines.js): the kinds picked by hand, and the last each paired one said, by id. @type {MachinesState} */
  machines: { picks: {}, seen: {} },
  /** The Quick bar's buttons, in order (js/quickbar.js), until the user picks others. @type {QuickButton[]} */
  quickBar: quickButtons(NEW_SETUP_QUICK_BAR),
  /** New terminal with the two splits, which dock together on their own, by name: where the rest were until moved (js/toolbar.js). @type {Record<string, ToolbarState>} */
  toolPlaces: {},
  /** The groups of the title bar's buttons by name, in the order they sit when kept at the same place (js/toolbar.js). @type {string[]} */
  toolOrder: [],
  /** @type {DockState} */
  dock: {},
  /** @type {PaneBarState} */
  paneBar: {},
  /**
   * Schedules, their runs, and whether their window is open (js/schedules.js).
   * @type {SchedulesState}
   */
  schedules: { open: false, list: [], runs: [], boxHeights: {} },
  /** Whether the Snippets window is open (it opens again after a restart). */
  snippetsWindow: { open: false },
  /** What was told of the plans' limits (js/limitalerts.js), by account and window, and the last few told. @type {{ told: Record<string, import('./usagerules.js').LimitTold>, news: { title: string, detail: string, warn: boolean, at: number }[] }} */
  usage: { told: {}, news: [] },
  /** Team runs in the sidebar (js/teamrows.js): the ones unfolded to their members. */
  /** @type {{ unfolded: string[] }} */
  teamRows: { unfolded: [] },
  /** The heights dragged on a team run's page (js/teamsizes.js), the same for every run; a part without one has its usual height. @type {Record<string, number>} */
  teamSizes: {},
  /** Where the user has what stands beside a chat in Focus (js/focussidelayout.js), by the choice in Settings it started from. @type {Record<string, ChatSides>} */
  chatSides: {},
  /** The workspaces' bar and the small bars in Agentic (js/agenticbarstate.js). @type {Partial<AgenticBar>} */
  agenticBar: {},
  /** The + menu's pinned rows, in the order pinned (js/newmenupins.js). @type {string[]} */
  newMenuPins: [],
  /** What's folded on each team run's page, by run (js/teamfolds.js). @type {Record<string, TeamFold>} */
  teamFolds: {},
  /**
   * What the team page shows (js/teampage.js), for the sidebar to mark: a run, or a new run being started in a
   * workspace; away while the page is out in a window of its own. Not saved.
   * @type {{ run?: string, start?: string, away: boolean } | null}
   */
  teamPage: null,
  /**
   * The New workspace page (js/newworkspacepage.js) while a workspace is being set up on it: front while it covers the
   * terminals, not while the user is elsewhere. Not saved.
   * @type {{ front: boolean } | null}
   */
  newWorkspace: null,
  /**
   * The Settings page (js/settings/page.js) while it's open: front while it covers the terminals, not while the user is
   * elsewhere. Not saved.
   * @type {{ front: boolean } | null}
   */
  settingsPage: null,
  /**
   * Where the Notepad's and the Snippets window's own windows were last, by window (js/windows.js), so they open there.
   * @type {Record<string, import('./windows.js').WindowPlace>}
   */
  windowPlaces: {},
  /**
   * The windows of their own kept on top of every other window (their pins), by window (js/windows.js).
   * @type {Record<string, true>}
   */
  windowsOnTop: {},
  /**
   * The terminal colours of the theme plugins that are on (plugins.js).
   * @type {PluginTheme[]}
   */
  pluginThemes: [],
  /**
   * Folders recently used (workspace folders, where shells went), newest first; the "Go to" picker offers them.
   * @type {string[]}
   */
  recentDirs: [],
  /**
   * Profiles from the host; the first is the default.
   * @type {SessionProfile[]}
   */
  profiles: [],
  /**
   * AppSettings from the host, in its groups (terminal, interface, changes…): the host sends them, defaults included,
   * before the page boots, and checks and saves each group the page changes (settings.js).
   * @type {AppSettings}
   */
  settings: /** @type {AppSettings} */ (/** @type {unknown} */ (Object.fromEntries(SETTINGS_GROUPS.map(group => [group, {}])))),
};

let counter = 0;
/**
 * Ids stay unique across restarts: time-based, plus a counter for ids made in the same millisecond.
 * @param {string} prefix
 */
export const newId = prefix => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`;

// ---- Events ----

/** The page's events (on, emit): what changed, or what a module asks another to do. */
export const EVENTS = Object.freeze({
  agent: 'agent',
  /** A paired computer said what the agent in its terminal shown here does (its tab): js/chatagent.js. Only the Chat view follows it. */
  chatAgent: 'chatAgent',
  /** "Allow all from now on" pressed on a terminal's prompt (its tab): js/alloweverything.js turns the flag on. */
  allowAll: 'allowAll',
  /** A terminal's agent was allowed something without asking (its tab): js/allowedlist.js has it. */
  allowed: 'allowed',
  /** Allow or Deny pressed on a Chat card's permission prompt ({ tab, allow, doc }): js/agentanswer.js answers it. */
  answerPermission: 'answerPermission',
  /** The user came to a terminal from its news: { tab, about } (js/arrived.js). Its Chat scrolls to it (js/compact.js). */
  arrived: 'arrived',
  /** The window's background changed whether the terminals draw one of their own (js/backgrounds.js). */
  backdrop: 'backdrop',
  changes: 'changes',
  claudeUsage: 'claudeUsage',
  /** A clone started, got further or ended (js/clones.js): the status bars and New workspace show it. */
  clones: 'clones',
  commandEnding: 'commandEnding',
  commandStarted: 'commandStarted',
  /** A terminal's shell moved to another folder (OSC 7): tab.cwd. */
  cwd: 'cwd',
  dialogClosed: 'dialogClosed',
  /** A chat was drawn, or its view came or went (its tab): js/focuschat.js draws what's beside it. */
  chatDrawn: 'chatDrawn',
  /** What stands beside a chat in Focus was moved, shown or hidden (js/focussidelayout.js). */
  chatSides: 'chatSides',
  // Minimal's dock moved to another edge from its menu, or hides or not (js/toolbarmenu.js).
  dock: 'dock',
  /** A terminal's prompt box got its first words or picture, or lost its last (its tab): js/draftmark.js. */
  draft: 'draft',
  focus: 'focus',
  /** A workspace in Focus shows another terminal, or has another width (the workspace): js/focuschat.js. */
  focusShown: 'focusShown',
  gitChanged: 'gitChanged',
  history: 'history',
  /** The Notification center's list changed (cleared): the phones get it again. */
  inbox: 'inbox',
  /** The Notepad's pages changed: their text, their names, or which there are (js/notepad.js). */
  notepad: 'notepad',
  openAgentChanges: 'openAgentChanges',
  /** The Usage window to show, on Limits (js/quickbar.js opens it by its button). */
  openUsage: 'openUsage',
  /** The Usage window opened or closed. */
  usageWindow: 'usageWindow',
  /** A list to show in To do: { kind, id } (js/todo.js). */
  openTodo: 'openTodo',
  /** A text file to show in Notepad, on a workspace's page: { path, ws, line, instead } (js/notepad.js). */
  openFilePage: 'openFilePage',
  /** A text to show in a new Notepad page: { name, text } (js/notepad.js). */
  newNotepadPage: 'newNotepadPage',
  /** Files and folders dragged out of the Files panel were dropped on a terminal: { tab, x, y } (js/filepanel.js asks what to do). */
  panelDrop: 'panelDrop',
  /** A clip dragged from Clipboard onto a terminal: { tab, id } (js/clipboard.js pastes it). */
  clipDrop: 'clipDrop',
  /** A task dragged from To do onto an agent's terminal: { tab, id } (js/todoterminal.js starts the agent on it). */
  taskDrop: 'taskDrop',
  /** Clipboard's clips changed (js/clipboard.js): the phones get the new list (js/phone.js). */
  clips: 'clips',
  openChangedFiles: 'openChangedFiles',
  openGit: 'openGit',
  openSettings: 'openSettings',
  schedules: 'schedules',
  /** A computer's kind changed (js/machines.js): its icon is drawn again, and the paired computers told. */
  machines: 'machines',
  /** Terminals may have come into sight (a workspace shown, a terminal moved; js/panes.js): what waited to be drawn in them is. */
  layerShown: 'layerShown',
  /** The paired computers or what they show changed, or one was folded (js/remotepc.js): the sidebar draws them again. */
  computers: 'computers',
  /** The schedules' clock ticked: when things run next reads differently, though nothing changed. */
  scheduleClock: 'scheduleClock',
  openSchedules: 'openSchedules',
  /** Open the notification center (a question's desktop notification was clicked). */
  openInbox: 'openInbox',
  openSnippets: 'openSnippets',
  opened: 'opened',
  /** A new terminal is about to get its view: { tab, plain } (plain: nothing said where or what it runs). js/worktreeopen.js may hold its start. */
  placing: 'placing',
  planChanged: 'planChanged',
  plugins: 'plugins',
  previewDropped: 'previewDropped',
  previewShown: 'previewShown',
  prompt: 'prompt',
  remoteCwd: 'remoteCwd',
  profiles: 'profiles',
  results: 'results',
  scratchClosed: 'scratchClosed',
  seen: 'seen',
  settings: 'settings',
  showTab: 'showTab',
  sidebar: 'sidebar',
  /** A worktree's folder is about to be removed (its path): what shows it lets go of it. */
  worktreeRemoving: 'worktreeRemoving',
  snippets: 'snippets',
  tab: 'tab',
  /** Another number of a terminal's background tasks run, or its agent's finish now waits for them (agentChanged). */
  tasks: 'tasks',
  /** An agent's finish that was held (js/newsheld.js) is news now: its terminal. */
  news: 'news',
  tabClosed: 'tabClosed',
  /** Agent teams or a run changed (js/teamstate.js): the run, when it's one. */
  teams: 'teams',
  /** An agent's workers changed (js/workers.js): the terminal of the agent that started them. */
  workers: 'workers',
  /** A chat's prompts sent to new agents changed (js/sentprompts.js): the chat's terminal. */
  sentPrompts: 'sentPrompts',
  /** A chat's hand-over to another agent began, went on or ended (js/handover.js): the chat's terminal. */
  handOver: 'handOver',
  /** The lines of the agents before in a chat were read (js/chatearlier.js): the chat's terminal. */
  chatEarlier: 'chatEarlier',
  /** An agent's chat is asked for, open or closed (a js/inbox.js Note's fields): js/inboxpanel.js goes there or brings it back. */
  openChat: 'openChat',
  /** The saved goals came or changed (js/savedgoals.js). */
  savedGoals: 'savedGoals',
  /** A team member's terminal was gone to (a notification, the palette, a click): its run's page shows it (js/teampage.js). */
  teamTab: 'teamTab',
  /** A run's page is asked for (its id), from where the page can't be reached (js/teampage.js opens it). */
  openRun: 'openRun',
  /** A new run is asked for in a workspace (its id): the start page opens (js/teampage.js). */
  startRun: 'startRun',
  /** What the team page shows changed (a run, the start page, nothing): the sidebar marks its row. */
  teamPage: 'teamPage',
  /** The New workspace page opened, went out of sight or ended: the sidebar's row for it follows. */
  newWorkspacePage: 'newWorkspacePage',
  /** The Settings page opened, went out of sight, showed another section or closed: the sidebar's row for it follows. */
  settingsPage: 'settingsPage',
  tags: 'tags',
  /** What's pinned to the title bars changed, or what one terminal's pinned buttons show (its tab): js/titlepins.js. */
  titlePins: 'titlePins',
  toggleNotepad: 'toggleNotepad',
  terminalOpened: 'terminalOpened',
  /** A To do list or a note changed: what shows it draws it again (js/todopanel.js). */
  todo: 'todo',
  workspaces: 'workspaces',
  workspaceClosed: 'workspaceClosed',
});

/** @type {Map<string, Array<(arg: any) => void>>} */
const listeners = new Map();

/**
 * Subscribes to one of EVENTS: what changed ('workspaces', 'tab', 'tags', 'sidebar'…), or what a module asks another
 * to do. The handler gets what the event carries.
 * @param {string} event
 * @param {(arg: any) => void} fn
 */
export function on(event, fn) {
  if (!listeners.has(event)) listeners.set(event, []);
  listeners.get(event)?.push(fn);
}

/**
 * @param {string} event
 * @param {any} [arg]
 */
export function emit(event, arg) {
  for (const fn of listeners.get(event) ?? []) fn(arg);
}

// ---- Lookups ----

/** @param {string | null | undefined} id */
export const wsById = id => state.workspaces.find(w => w.id === id) ?? state.remoteSpaces.find(w => w.id === id) ?? state.teamSpaces.find(w => w.id === id);
export const activeWs = () => wsById(state.activeId);
/** Whether the New workspace page covers the terminals: no workspace is the one in front then. */
export const newWorkspaceInFront = () => !!state.newWorkspace?.front;
/** Whether the Settings page covers the terminals. */
export const settingsInFront = () => !!state.settingsPage?.front;
/**
 * A terminal's profile (the first one when its own is gone).
 * @param {Tab} tab
 * @returns {SessionProfile | undefined}
 */
export const profileOf = tab => state.profiles.find(p => p.id === tab.profile) ?? state.profiles[0];
/**
 * A profile for an SSH host or connection.
 * @param {SessionProfile | null | undefined} profile
 */
export const isSshProfile = profile => profile?.source === PROFILE_SOURCE.ssh;
/**
 * A terminal on an SSH host: its shell, folders and files are the server's.
 * @param {Tab} tab
 */
export const isSsh = tab => isSshProfile(profileOf(tab));
/**
 * The profiles whose terminals' files aren't on this machine.
 * @type {readonly string[]}
 */
export const REMOTE_SOURCES = Object.freeze([PROFILE_SOURCE.ssh, PROFILE_SOURCE.wsl, PROFILE_SOURCE.docker,
  PROFILE_SOURCE.kubernetes, PROFILE_SOURCE.serial]);
/**
 * A profile for somewhere else: an SSH host, a WSL distribution, a container or a serial port.
 * @param {SessionProfile | null | undefined} profile
 */
export const isRemoteProfile = profile => REMOTE_SOURCES.includes(profile?.source ?? '');
/**
 * A terminal whose files aren't on this machine: SSH, WSL, containers, serial ports, or a shell in a folder of
 * another machine's.
 * @param {Tab} tab
 */
export function isRemote(tab) {
  if (isRemoteProfile(profileOf(tab)) || tab.remoteCwd != null) return true;
  // On Windows a folder like /home/me is on another machine (Git Bash's /c/Users/me is this one's C: drive); on
  // Linux it's this one's.
  return platform === PLATFORM.windows && /^\/(?![a-zA-Z](\/|$))/.test(tab.cwd ?? '');
}
/** The shell for new terminals: the one chosen in Settings, else the first detected. */
export const defaultProfile = () =>
  (state.profiles.some(p => p.id === state.settings.shells.defaultProfile) ? state.settings.shells.defaultProfile : state.profiles[0]?.id);

/** A tab's name when it has none of its own and its profile is gone. */
export const DEFAULT_TAB_TITLE = 'Terminal';

/**
 * A terminal's name whatever runs in it: what the user named it, else its shell's name ("claude in PowerShell").
 * @param {Tab} tab
 */
export const shellTitle = tab => tab.name || profileOf(tab)?.name || DEFAULT_TAB_TITLE;

/**
 * The profiles whose names are only a shell's. A server's says where the terminal is, and the user named their own: those stay.
 * @type {readonly string[]}
 */
const SHELL_SOURCES = [PROFILE_SOURCE.local, PROFILE_SOURCE.wsl];

/**
 * The name of the task its agent's session works on (js/taskname.js), while names by task are on, or null. A new session
 * has none until its first prompt; one resumed has its own again, from the start: until its agent names its session, the
 * one resuming is it, so it isn't called after its agent meanwhile.
 * @param {Tab} tab
 */
function taskTitle(tab) {
  const session = tab.agent?.session ?? tab.resumingSession ?? tab.handing?.talk?.session ?? null;
  const task = tab.taskNames?.find(t => t.session === session);
  return task && state.settings.agents.nameByTask && !tab.taskNameOff ? task.name : null;
}

/**
 * Whether a terminal shows its agent's name (or its task's) while one runs: its shell is local or WSL's, not a server's
 * or one the user named.
 * @param {Tab} tab
 */
export function showsAgentName(tab) {
  const profile = profileOf(tab);
  return !!profile && SHELL_SOURCES.includes(sourceOf(profile));
}

/**
 * The agent's name, for a terminal called after its shell while one runs in it or is on its way (as its badge shows), or
 * null: its task's when it has one.
 * @param {Tab} tab
 */
function agentTitle(tab) {
  if (tab.virtual || !showsAgentName(tab)) return null;
  const agent = shownAgent(tab) ?? comingAgent(tab);
  // A session still to resume (its agent not running yet) goes by its task's name already.
  if (!agent) return tab.resuming || tab.start?.resumeSession ? taskTitle(tab) : null;
  return taskTitle(tab) ?? agentKind(agent).name;
}

/**
 * The name shown for a tab: what the user named it, else the agent's while one runs in it, else its shell's.
 * @param {Tab} tab
 */
export const tabTitle = tab => tab.name || agentTitle(tab) || shellTitle(tab);

/**
 * What a rename leaves as a terminal's own name: null, following its shell and agent, for an empty name or one of theirs.
 * @param {Tab} tab
 * @param {string} typed
 */
export function nameToKeep(tab, typed) {
  const name = typed.trim();
  return name && name !== profileOf(tab)?.name && name !== agentTitle(tab) ? name : null;
}

/**
 * What a terminal is doing, as the indicator next to its title shows it.
 * @typedef {{ kind: string, title: string, percent?: number }} Activity
 */

/** The kinds of activity (Activity.kind), as the indicator draws them. */
export const ACTIVITY = Object.freeze({
  needs: 'needs', error: 'error', paused: 'paused', done: 'done', percent: 'percent', spin: 'spin', hibernated: 'hibernated',
});

/** A full progress bar, in percent. */
const FULL_PERCENT = 100;

/** The progress states an app reports with OSC 9;4 (1 is a percentage, 2 an error, 4 paused). */
const PROGRESS = Object.freeze({ percent: 1, error: 2, paused: 4 });

/**
 * What an agent's state looks like next to a terminal's title (see agentActivity).
 * @type {Record<string, (agent: AgentInfo) => Activity>}
 */
const AGENT_ACTIVITY = {
  [AGENT_STATE.needsInput]: a => ({
    kind: ACTIVITY.needs,
    title: a.tool && a.tool !== CLAUDE_TOOL.askUserQuestion ? `${agentKind(a.kind).short} needs you: allow ${a.tool}?`
      : a.source === AGENT_SOURCE.poll && a.message ? `${agentKind(a.kind).short} needs you: ${a.message}`
        : `${agentKind(a.kind).short} needs your input`,
  }),
  [AGENT_STATE.attention]: a => ({ kind: ACTIVITY.needs, title: a.message ? `Wants your attention: ${a.message}` : 'Wants your attention' }),
  [AGENT_STATE.error]: a => ({ kind: ACTIVITY.error, percent: FULL_PERCENT, title: `${agentKind(a.kind).short} stopped with an error${a.reason ? `: ${a.reason}` : ''}` }),
  [AGENT_STATE.done]: a => ({ kind: ACTIVITY.done, title: `${agentKind(a.kind).short} finished: your turn` }),
  [AGENT_STATE.working]: a => ({ kind: ACTIVITY.spin, title: `${agentKind(a.kind).short} is working…` }),
};

/**
 * How many of a terminal's background tasks (js/backgroundtasks.js) still run.
 * @param {Tab} tab
 */
export const runningTasks = tab => (tab.shellTasks ?? []).filter(t => t.state === TASK_STATE.running).length;

/**
 * How many agents a terminal's agent started in the background (js/subagents.js) still run. A foreground one ends
 * with the agent's turn, so it isn't waited for.
 * @param {Tab} tab
 */
export const runningAgents = tab => [...(tab.subagents?.rows.values() ?? [])].filter(r => r.background && r.state === SUBAGENT_STATE.running).length;

/**
 * How many of a terminal's background tasks and background agents still run.
 * @param {Tab} tab
 */
export const runningBackground = tab => runningTasks(tab) + runningAgents(tab);

/**
 * "1 agent", "2 tasks": a count and its word.
 * @param {number} count
 * @param {string} word
 */
export const counted = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** The words counted() puts after a count, written once so every count of a kind says it the same way. */
export const COUNTED = Object.freeze({ agent: 'agent', task: 'task', backgroundTask: 'background task' });

/**
 * What a terminal's agent waits for after its turn: its background agents and tasks.
 * @param {Tab} tab
 */
export function waitingFor(tab) {
  const agents = runningAgents(tab), tasks = runningTasks(tab);
  const what = [agents ? counted(agents, COUNTED.agent) : '', tasks ? counted(tasks, COUNTED.backgroundTask) : ''].filter(Boolean);
  return `Waiting for ${what.join(' and ')}`;
}

/** States the agent's own look wins over its background work: it works, needs you, or failed. @type {Set<string>} */
const OVER_TASKS = new Set([AGENT_STATE.needsInput, AGENT_STATE.error, AGENT_STATE.working]);

/**
 * The agent's state from its hooks (tab.agent), when it has something to show. An agent whose turn ended while its
 * background tasks run still spins: it isn't done until they are.
 * @param {Tab} tab
 * @param {boolean} spins whether work shows too
 * @returns {Activity | null}
 */
function agentActivity(tab, spins) {
  if (runningBackground(tab) && !OVER_TASKS.has(tab.agent?.state ?? '')) {
    return spins ? { kind: ACTIVITY.spin, title: waitingFor(tab) } : null;
  }
  const show = tab.agent && AGENT_ACTIVITY[tab.agent.state];
  if (!show || !tab.agent) return null;
  // The spinner setting covers "working"; waiting for you, errors and "done" always show.
  if (tab.agent.state === AGENT_STATE.working && !spins) return null;
  return show(tab.agent);
}

/**
 * What a terminal is doing, for the indicator next to its title. An agent's own report from its hooks wins; then
 * progress an app reported (OSC 9;4: Claude Code without hooks, winget, PowerShell progress bars); then the host's
 * "a command is running" (tab.busy, the program's name). Null when idle or when Settings turned the spinner off.
 * @param {Tab} tab
 * @returns {Activity | null}
 */
export const activityOf = tab => activityIn(tab, state.settings.interface.showActivity !== false);

/**
 * What a terminal is doing, also with the spinner turned off in Settings: for a list of what still runs.
 * @param {Tab} tab
 */
export const workOf = tab => activityIn(tab, true);

/** The hand-over progress bar owns status until the incoming agent answers. @param {Tab} tab */
export const handoverProgress = tab => !!(tab.handing || tab.takingOver);

/**
 * @param {Tab} tab
 * @param {boolean} spins whether work shows too
 * @returns {Activity | null}
 */
function activityIn(tab, spins) {
  if (handoverProgress(tab) && !tab.startAsks && tab.agent?.state !== AGENT_STATE.needsInput) return null;
  if (tab.hibernated) return { kind: ACTIVITY.hibernated, title: `Asleep to save memory. ${tab.setAside ? 'Show' : 'Open'} it to continue the conversation.` };
  const agent = agentActivity(tab, spins);
  if (agent) return agent;
  // It asks something before it can report (js/startasks.js).
  if (tab.startAsks && !runsClaude(tab) && runningAgent(tab)) return { kind: ACTIVITY.needs, title: `${agentKind(runningAgent(tab)).short} needs your input` };
  // Claude Code reporting in (hooks, poll) says when it works. Idle, it waits for the user: the command it runs in
  // isn't busy, though over ssh nothing else says so (the host sees only ssh, see commandRunning).
  if (runsClaude(tab) || !spins) return null;
  const p = tab.progress;
  if (p) {
    const at = p.percent ? ` at ${p.percent}%` : '';
    if (p.state === PROGRESS.error) return { kind: ACTIVITY.error, percent: p.percent || FULL_PERCENT, title: `Reported an error${at}` };
    if (p.state === PROGRESS.paused) return { kind: ACTIVITY.paused, percent: p.percent || FULL_PERCENT, title: `Paused${at}` };
    if (p.state === PROGRESS.percent) return { kind: ACTIVITY.percent, percent: p.percent, title: `${p.percent}% done` };
    return { kind: ACTIVITY.spin, title: 'Working…' };
  }
  if (tab.busy) return { kind: ACTIVITY.spin, title: `Running ${tab.busy}` };
  return commandRunning(tab) ? { kind: ACTIVITY.spin, title: 'Running a command' } : null;
}

/** How long a command marked by shell integration runs before it gets a spinner (a quick `dir` shouldn't flash). */
export const COMMAND_DELAY = 500;

/**
 * A command the shell marked as running (OSC 133, see terminals.js) for a while, outside an interactive program
 * (ssh, a nested claude: they wait for the user) and outside full-screen apps (vim, less, htop).
 * @param {Tab} tab
 */
function commandRunning(tab) {
  const c = tab.command;
  return !!c && !tab.interactive && Date.now() - c.startedAt >= COMMAND_DELAY
    && tab.view?.term?.buffer.active.type !== 'alternate' && !STARTS_CLAUDE.test(tab.running?.command ?? '');
}

/**
 * A command line that starts Claude Code or Codex (`claude`, `cd x && codex`, a restored `cd …; claude --resume …`):
 * it waits for the user (a folder to trust, a prompt) until its hooks say otherwise, which over ssh nothing else can tell.
 */
const STARTS_CLAUDE = new RegExp(String.raw`(?:^|[;&|(]\s*)(?:${AGENT_PROGRAMS.join('|')})(?:\s|$)`);

/**
 * What resumes an agent's session: `claude --resume <id>`, or `codex resume <id>` for Codex.
 * @param {string} session
 * @param {string | null | undefined} kind one of AGENT_KIND; Claude Code when not said
 */
export const resumeAgentCommand = (session, kind) => agentKind(kind).resume?.(session) ?? null;

/** States that tell the user something happened; arriving out of sight, they stay unread until looked at. */
/** @type {Set<string>} */
const NEWS = new Set([AGENT_STATE.done, AGENT_STATE.error, AGENT_STATE.attention]);

/**
 * Whether the user can see a terminal now: its workspace is showing and the window is in front (the host's word,
 * js/windowshown.js, as well as the page's focus). One in a window of its own: that window has the focus. One set aside
 * isn't on screen at all, nor is one that Focus (js/focuslayer.js) isn't showing.
 * @param {Tab} tab
 */
export const isInView = tab => (tab.setAside ? false : tab.detached
  ? !!tab.view?.el.ownerDocument.hasFocus()
  : tab.wsId === state.activeId && !behindFocus(tab) && windowInFront() && document.hasFocus());

/** Whether its workspace is in Focus on another terminal, or on Git, To do or a Notepad page. @param {Tab} tab */
export function behindFocus(tab) {
  const ws = wsById(tab.wsId);
  return !!ws && isFocusView(ws) && (ws.focusId !== tab.id || toolCovers(ws));
}

/**
 * Whether a terminal is out of its workspace's layout: in a window of its own, or set aside (the layout is drawn
 * without it, and keeps its place).
 * @param {Tab | undefined} tab
 */
export const isAway = tab => !!tab && (!!tab.detached || !!tab.setAside);

/**
 * The terminal a workspace focuses when it has none in focus: its first one that isn't set aside (focusing that would
 * bring it back).
 * @param {Workspace} ws
 */
export const firstShown = ws => tabsOf(ws).find(t => !t.setAside);

/** Where a running agent's reports come from. @type {Set<string | undefined>} */
const REPORTING = new Set([AGENT_SOURCE.hooks, AGENT_SOURCE.poll, AGENT_SOURCE.program]);

/**
 * Whether an agent runs in this terminal now (tab.agent.kind): its hooks, the `claude agents` poll or the agent itself
 * (agentstatus.js) reported it, and it hasn't exited (an exit clears tab.agent). Output alerts set tab.agent too, with source "alert"; those don't count.
 * @param {Tab | null | undefined} tab
 */
export const runsClaude = tab => REPORTING.has(tab?.agent?.source);

/**
 * The agent running in a terminal (one of AGENT_KIND), or null: what its hooks say, or else the program the host sees
 * in it (codex.exe), so its badge shows as it starts, before its first hook (Codex's wait until the user trusts them).
 * @param {Tab | null | undefined} tab
 */
export const runningAgent = tab => (runsClaude(tab) ? tab?.agent?.kind ?? AGENT_KIND.claude : agentOfProgram(tab?.interactive));

/**
 * The agent a terminal is called after and its chat is with: the one running, or, while another takes its place
 * (js/handover.js), the one that left.
 * @param {Tab | null | undefined} tab
 */
export const shownAgent = tab => runningAgent(tab) ?? tab?.handing?.here ?? null;

/** Those of them that can run with nobody watching. */
export const unattendedAgents = () => installedAgents().filter(kind => AGENTS[kind].unattended);

/** The agents installed here, in the order they're offered: the host offers an agent's profile only then (SessionProfiles.cs). */
export const installedAgents = () => Object.keys(AGENTS).filter(kind => state.profiles.some(p => agentOfCommand(p.startCommand) === kind));

/**
 * An agent's states that end its turn (Stop, StopFailure).
 * @type {Set<string>}
 */
export const TURN_ENDS = new Set([AGENT_STATE.done, AGENT_STATE.error]);

/**
 * Some of a terminal's background work ended: once none runs, a "done" held back for it is news now, with its
 * notifications.
 * @param {Tab} tab
 */
export function backgroundEnded(tab) {
  if (!tab.agent?.heldDone || tab.agent.state !== AGENT_STATE.done || runningBackground(tab)) return;
  tab.agent.at = Date.now();
  agentChanged(tab, true);
}

/** Whether a terminal is a worker's whose report reaches the agent that started it. @param {Tab} tab */
export function starterHears(tab) {
  const starter = tab.worker ? state.tabs.get(tab.worker.parent) : null;
  return !!starter && !!runningAgent(starter);
}

/** A finish that was held is news now: its agent didn't go on by itself. @param {Tab} tab */
export function releaseNews(tab) {
  if (!tab.agent?.newsHeld || !state.tabs.has(tab.id)) return;
  tab.agent.newsHeld = false;
  tab.agent.newsAt = Date.now();
  tab.agent.unread = !isInView(tab);
  activityChanged(tab, true);
  emit(EVENTS.news, tab);
}

/**
 * Call after changing tab.agent: news that arrives out of sight is marked unread (bold in the sidebar, a badge on
 * the rail) until the terminal is focused. See markSeen. A turn that ended, or an agent that's gone, takes the
 * progress it reported (OSC 9;4) with it: left uncleared, it would spin on once "done" has been seen.
 * @param {Tab} tab
 * @param {boolean} [mayGoOn] its background work just ended, so it may go on by itself: its finish isn't news yet
 */
export function agentChanged(tab, mayGoOn = false) {
  if (!tab.agent || TURN_ENDS.has(tab.agent.state)) tab.progress = null;
  // A turn that ended while background tasks or agents run isn't news yet: "done" waits for them (backgroundEnded).
  if (tab.agent?.state === AGENT_STATE.done && runningBackground(tab)) {
    tab.agent.heldDone = true;
    tab.agent.unread = false;
    activityChanged(tab, true);
    emit(EVENTS.tasks, tab);
    return;
  }
  if (tab.agent) tab.agent.heldDone = false;
  if (tab.agent && tab.agent.state !== AGENT_STATE.done) tab.agent.newsAt = undefined;
  // Said again with more known of it (its session): the same finish still waits.
  if (tab.agent) tab.agent.newsHeld = isNewsHeld(tab, state.tabs.values(), { starterHears: starterHears(tab), mayGoOn: mayGoOn || !!tab.agent.newsHeld });
  if (tab.agent) tab.agent.unread = NEWS.has(tab.agent.state) && !tab.agent.newsHeld && !isInView(tab);
  // An agent has worked here: the changed-files list on the header stays, even after it exits (js/header.js).
  if (tab.agent) tab.agentSeen = true;
  activityChanged(tab, true);
  emit(EVENTS.agent, tab);
}

/**
 * The user focused the terminal: unread news is now seen, and "done" or "wants attention" has been dealt with.
 * @param {Tab} tab
 */
export function markSeen(tab) {
  emit(EVENTS.seen, tab);
  // An agent's bell that came while it was in view isn't unread, but focusing it still deals with it.
  if (tab.agent?.state === AGENT_STATE.attention && !tab.agent.unread) {
    tab.agent.state = AGENT_STATE.idle;
    activityChanged(tab, true);
    return;
  }
  if (!tab.agent?.unread) return;
  tab.agent.unread = false;
  if (tab.agent.state === AGENT_STATE.done || tab.agent.state === AGENT_STATE.attention) tab.agent.state = AGENT_STATE.idle;
  activityChanged(tab, true);
}

/** @param {Tab} tab */
export const isUnread = tab => !!tab.agent?.unread;

let activityFrame = 0;
let sidebarDirty = false;
/** @type {Set<Tab>} */
const activityTabs = new Set();

/**
 * Redraws a terminal's activity on the next frame (many updates in a frame draw once). The sidebar only redraws
 * when a terminal starts or stops being active, not for every percent.
 * @param {Tab} tab
 * @param {boolean} [startedOrStopped]
 */
export function activityChanged(tab, startedOrStopped = false) {
  activityTabs.add(tab);
  sidebarDirty ||= startedOrStopped;
  if (activityFrame) return;
  activityFrame = requestAnimationFrame(() => {
    activityFrame = 0;
    for (const t of activityTabs) emit(EVENTS.tab, t);
    activityTabs.clear();
    if (sidebarDirty) {
      sidebarDirty = false;
      emit(EVENTS.workspaces);
    }
  });
}

/**
 * The order activity is shown in where only one fits (a workspace row): what needs the user comes first.
 * @type {string[]}
 */
const URGENCY = [ACTIVITY.needs, ACTIVITY.error, ACTIVITY.paused, ACTIVITY.done, ACTIVITY.percent, ACTIVITY.spin, ACTIVITY.hibernated];

/**
 * The most urgent activity among some terminals, or null.
 * @param {Iterable<Tab>} tabs
 * @param {(tab: Tab) => Activity | null} [shown] what each of them shows
 */
export function mostUrgentActivity(tabs, shown = activityOf) {
  /** @type {Activity | null} */
  let best = null;
  for (const tab of tabs) {
    const activity = shown(tab);
    if (activity && (!best || URGENCY.indexOf(activity.kind) < URGENCY.indexOf(best.kind))) best = activity;
  }
  return best;
}

/**
 * A workspace's tabs in layout order (left to right, top to bottom).
 * @param {Workspace} ws
 * @returns {Tab[]}
 */
export const tabsOf = ws => [...leaves(ws.root)].flatMap(leaf => state.tabs.get(leaf.tabId) ?? []);

/** @param {string} name */
export const tagColor = name => state.tags.find(t => t.name === name)?.color ?? '#8a8a8a';

/**
 * Adds a tag to the registry if it's new.
 * @param {string} name
 * @param {string} [color]
 */
export function ensureTag(name, color) {
  let tag = state.tags.find(t => t.name === name);
  if (!tag) {
    tag = { name, color: color ?? TAG_COLORS[state.tags.length % TAG_COLORS.length] };
    state.tags.push(tag);
    emit(EVENTS.tags);
  }
  return tag;
}

// ---- Tree helpers ----

// A tree's nodes: { kind: 'leaf', tabId }, { kind: 'split', dir, ratio, a, b }, { kind: 'tabs', items, active } (a
// group of leaves shown as tabs) and { kind: 'preview' }, the change preview's pane (js/preview.js). A preview isn't a tab, so leaves(), tabsOf() and everything built on them skip it,
// and it's never saved.

/**
 * The tabs' leaves in a tree, in layout order.
 * @param {LayoutNode | null | undefined} node
 * @returns {Generator<LeafNode>}
 */
export function* leaves(node) {
  if (!node) return;
  if (node.kind === NODE.leaf) {
    yield node;
  } else if (node.kind === NODE.split) {
    yield* leaves(node.a);
    yield* leaves(node.b);
  } else if (node.kind === NODE.tabs) {
    yield* node.items;
  }
}

/**
 * The tab group a tab is in, or null when it has a place of its own.
 * @param {Workspace} ws
 * @param {string} tabId
 * @param {LayoutNode | null} [node]
 * @returns {TabsNode | null}
 */
export function groupOf(ws, tabId, node = ws.root) {
  if (!node) return null;
  if (node.kind === NODE.tabs) return node.items.some(leaf => leaf.tabId === tabId) ? node : null;
  return node.kind === NODE.split ? groupOf(ws, tabId, node.a) ?? groupOf(ws, tabId, node.b) : null;
}

/**
 * The tab to focus in a node: a group's shown tab, else the first one.
 * @param {LayoutNode | null | undefined} node
 * @returns {string | null}
 */
export const firstTabOf = node => node?.kind === NODE.tabs ? node.active : leaves(node).next().value?.tabId ?? null;

/**
 * The change preview's node in a tree, or null.
 * @param {LayoutNode | null | undefined} node
 * @returns {PreviewNode | null}
 */
export function findPreview(node) {
  if (!node) return null;
  if (node.kind === NODE.preview) return node;
  return node.kind === NODE.split ? findPreview(node.a) ?? findPreview(node.b) : null;
}

/**
 * A copy of the tree without the change preview (its split collapses to the other side).
 * @param {LayoutNode | null | undefined} node
 * @returns {LayoutNode | null}
 */
export function withoutPreview(node) {
  if (!node || node.kind === NODE.preview) return null;
  if (node.kind !== NODE.split) return node;
  const a = withoutPreview(node.a);
  const b = withoutPreview(node.b);
  if (!a || !b) return a ?? b;
  return a === node.a && b === node.b ? node : { ...node, a, b };
}

/**
 * The tree with one of its nodes replaced (in place below the top; the new top is returned).
 * @template {LayoutNode | null} T
 * @param {T} node
 * @param {LayoutNode} target
 * @param {LayoutNode} replacement
 * @returns {T | LayoutNode}
 */
export function replaceNode(node, target, replacement) {
  if (node === target) return replacement;
  if (node?.kind === NODE.split) {
    node.a = replaceNode(node.a, target, replacement);
    node.b = replaceNode(node.b, target, replacement);
  } else if (node?.kind === NODE.tabs) {
    node.items = node.items.map(item => /** @type {LeafNode} */ (replaceNode(item, target, replacement)));
  }
  return node;
}

/**
 * The split or tab group a node is directly in, or null.
 * @param {LayoutNode | null | undefined} node
 * @param {LayoutNode} target
 * @returns {SplitNode | TabsNode | null}
 */
export function findParent(node, target) {
  if (node?.kind === NODE.tabs) return node.items.includes(/** @type {LeafNode} */ (target)) ? node : null;
  if (!node || node.kind !== NODE.split) return null;
  if (node.a === target || node.b === target) return node;
  return findParent(node.a, target) || findParent(node.b, target);
}

/**
 * @param {Workspace} ws
 * @param {string} tabId
 */
export const findLeaf = (ws, tabId) => [...leaves(ws.root)].find(leaf => leaf.tabId === tabId);

/**
 * Takes a tab's leaf out of its workspace tree, collapsing the parent split. Returns the sibling that took its place
 * (null when the tree is now empty).
 * @param {Workspace} ws
 * @param {string} tabId
 * @returns {LayoutNode | null}
 */
export function detachLeaf(ws, tabId) {
  const leaf = findLeaf(ws, tabId);
  if (!leaf) return null;
  if (ws.root === leaf) {
    ws.root = null;
    return null;
  }
  const parent = findParent(ws.root, leaf);
  if (!parent) return null;
  if (parent.kind === NODE.tabs) {
    // Out of a tab group: its neighbour is shown instead, and a group of one is a plain pane again.
    const at = parent.items.indexOf(leaf);
    parent.items.splice(at, 1);
    if (parent.active === tabId) parent.active = parent.items[Math.min(at, parent.items.length - 1)].tabId;
    if (parent.items.length > 1) return parent;
    ws.root = replaceNode(ws.root, parent, parent.items[0]);
    return parent.items[0];
  }
  const sibling = parent.a === leaf ? parent.b : parent.a;
  ws.root = replaceNode(ws.root, parent, sibling);
  return sibling;
}

/**
 * Repairs tab groups read from a file: no empty or single groups, and a shown tab that is in the group.
 * @param {any} node
 * @returns {LayoutNode | null}
 */
function tidyGroups(node) {
  if (!node) return null;
  if (node.kind === NODE.split) {
    const a = tidyGroups(node.a), b = tidyGroups(node.b);
    return a && b ? { ...node, a, b } : a ?? b;
  }
  if (node.kind !== NODE.tabs) return node;
  /** @type {LeafNode[]} */
  const items = (Array.isArray(node.items) ? node.items : []).filter((/** @type {any} */ i) => i?.kind === NODE.leaf);
  if (items.length < 2) return items[0] ?? null;
  return { kind: NODE.tabs, items, active: items.some(i => i.tabId === node.active) ? node.active : items[0].tabId };
}

// ---- Recent folders ----

const MAX_RECENT_DIRS = 30;
/** Longest folder path remembered, in characters. */
const MAX_DIR_LENGTH = 400;

/**
 * Remembers a folder as just used (moves it to the front).
 * @param {string | null | undefined} path
 */
export function noteDir(path) {
  const dir = path?.trim().replace(/[/]+$/, '') || null;
  if (!dir || dir.length > MAX_DIR_LENGTH) return;
  const key = dir.toLowerCase();
  if (state.recentDirs[0]?.toLowerCase() === key) return;
  state.recentDirs = [dir, ...state.recentDirs.filter(d => d.toLowerCase() !== key)].slice(0, MAX_RECENT_DIRS);
  persist();
}

// ---- Persistence ----

/** How long after a change the workspaces are saved (changes in a burst save once). */
const SAVE_DELAY = 400;
const saveLater = debounce(() => saveNow(), SAVE_DELAY);

/** What a terminal's window is called among the windows' places (panes.js windowKey), before its id. */
export const TAB_WINDOW = 'tab-';

/** Saves workspaces, layouts and tab metadata shortly after a change (not once Termilly is closing: finalSave). */
export const persist = () => { if (!closing) saveLater(); };

/** Termilly is closing: what's saved now is what the next start sees. */
let closing = false;

/**
 * Termilly is closing: saves now, as things are, and nothing after. Its windows close next, and what they put back
 * then (a detached terminal into its workspace) mustn't be saved, so they open in their windows again.
 */
export function finalSave() {
  if (closing) return;
  saveNow();
  closing = true;
}

// The host closing the windows of their own: Termilly is closing, even when it asked for no last snapshot.
whenHostCloses(finalSave);

// A window that remembers its place (the Notepad's, the Snippets window's) keeps it here, saved with the rest.
// A window's pin (Always on top), kept the same way.
keepPins(key => state.windowsOnTop[key] === true, (key, on) => {
  if (on) state.windowsOnTop[key] = true;
  else delete state.windowsOnTop[key];
  persist();
});

keepPlaces(key => state.windowPlaces[key] ?? null, (key, place) => {
  state.windowPlaces[key] = place;
  persist();
});

export function saveNow() {
  saveLater.cancel();
  send(PAGE.stateSave, { state: serialize() });
}

function serialize() {
  return {
    version: 1,
    activeId: state.activeId,
    sidebar: state.sidebar,
    tags: state.tags,
    recentDirs: state.recentDirs,
    notepad: state.notepad,
    todo: state.todo,
    snippetsWindow: state.snippetsWindow,
    usage: state.usage,
    teamRows: state.teamRows,
    teamSizes: state.teamSizes,
    teamFolds: state.teamFolds,
    chatSides: state.chatSides,
    agenticBar: state.agenticBar,
    newMenuPins: state.newMenuPins,
    schedules: state.schedules,
    clips: state.clips,
    inbox: state.inbox,
    files: state.files,
    toolbar: state.toolbar,
    toolPlaces: state.toolPlaces,
    toolOrder: state.toolOrder,
    machines: state.machines,
    quickBar: state.quickBar,
    dock: state.dock,
    paneBar: state.paneBar,
    windowPlaces: state.windowPlaces,
    windowsOnTop: state.windowsOnTop,
    // tmux windows aren't saved: they're tmux's, and attaching again brings them back (tmux.js).
    workspaces: state.workspaces.filter(w => !w.tmux).map(({ id, name, color, cwd, agentsWorkIn, worktreesFrom, reviewWorkers, setAside, focusId, root, note, tasks, tasksRev, snippets, collapsed, view, news, copyTo, background, ...more }) => ({ ...savedTools(/** @type {Workspace} */ (more)), id, name, color, cwd, agentsWorkIn, worktreesFrom: worktreesFrom || undefined, reviewWorkers: reviewWorkers || undefined, setAside: setAside?.length ? setAside : undefined, focusId, tasks, tasksRev, root: withoutPreview(root), note, snippets, collapsed: collapsed || undefined, view, news, copyTo, background })),
    // A team member's terminal isn't saved: its run opens it again, resuming its session (Teams/TeamEngine.cs).
    tabs: [...state.tabs.values()].filter(t => !t.virtual && !t.team).map(t => {
      const { id, wsId, profile, name, tags, noHistory, startCwd, env, startCommand, worktree, note, tasks, tasksRev, agentRead, agentType, openedBy, startedFrom, startedBy, wasTerminals, sentPrompts, handed, agentSessions, promptsClearedAt, stepsClearedAt, compactView, chatSides, setAside, lineTimes, lineNumbers, alwaysNotify, allowEverything, taskNames, taskNameOff } = t;
      // In a window of its own: it opens in one again after a restart, where it was (windowPlaces).
      const windowed = t.detached || t.windowed || undefined;
      // While another agent takes its place, a restart brings back the one before, as it was.
      const own = t.handing ?? t.handoverRecovery ?? { handed, env };
      return { id, wsId, profile, name, tags, noHistory, startCwd, env: own.env, startCommand, worktree, note, tasks, tasksRev, agentRead, agentType, openedBy, startedFrom, startedBy, wasTerminals, sentPrompts, agentSessions, promptsClearedAt: promptsClearedAt || undefined, stepsClearedAt: stepsClearedAt && Object.keys(stepsClearedAt).length ? stepsClearedAt : undefined, lastCwd: lastFolderOf(t) ?? undefined, windowed, compactView, chatSides, setAside: setAside ?? (t.peeked ? Date.now() : undefined), lineTimes, lineNumbers, alwaysNotify, allowEverything, handed: own.handed ?? undefined, taskNames: taskNames?.length ? taskNames.map(t => ({ session: t.session, name: t.name })) : undefined, taskNameOff };
    }),
  };
}

/**
 * The folder a terminal's shell was last in, so it starts there again after a restart: on a server, the folder its
 * prompt or Termilly's integration there reported; here, the one its shell reported (OSC 7). Kept from the last
 * run until the shell reports one.
 * @param {Tab} tab
 * @returns {string | null}
 */
export function lastFolderOf(tab) {
  const server = isSsh(tab);
  const now = server ? tab.remoteCwd ?? (tab.cwd?.startsWith('/') ? tab.cwd : null) : tab.cwd;
  return now ?? tab.lastCwd ?? null;
}

/**
 * The text values of a saved object, by key: anything else in it (an older or hand-edited file) is left out.
 * @param {unknown} saved
 * @returns {Record<string, string>}
 */
const textsIn = saved => (saved && typeof saved === 'object'
  ? Object.fromEntries(Object.entries(saved).filter(([, v]) => typeof v === 'string')) : {});

/**
 * To do, the Clipboard, the Files panel, the Snippets window, schedules and the title bar's buttons, as serialize wrote
 * them; an older file may have none.
 * @param {any} saved
 */
function restorePanels(saved) {
  if (saved.toolbar && typeof saved.toolbar === 'object') state.toolbar = { ...saved.toolbar };
  if (saved.toolPlaces && typeof saved.toolPlaces === 'object') state.toolPlaces = { ...saved.toolPlaces };
  if (Array.isArray(saved.toolOrder)) state.toolOrder = saved.toolOrder.filter((/** @type {unknown} */ name) => typeof name === 'string');
  if (saved.dock && typeof saved.dock === 'object') state.dock = { ...saved.dock };
  state.machines = { picks: textsIn(saved.machines?.picks), seen: textsIn(saved.machines?.seen) };
  // Builds of this branch before the rename saved it as "shortcuts".
  const quickBar = saved.quickBar ?? saved.shortcuts;
  // Snippets could be on it once: a button of a kind there isn't any more goes.
  state.quickBar = !Array.isArray(quickBar) ? quickButtons(NEW_SETUP_QUICK_BAR)
    : quickBar.filter((/** @type {any} */ s) => QUICK_KINDS.has(s?.kind))
      .map((/** @type {any} */ s) => ({ kind: s.kind, ...textsIn({ id: s.id, ws: s.ws }) }));
  if (saved.paneBar && typeof saved.paneBar === 'object') state.paneBar = { ...saved.paneBar };
  if (saved.todo && typeof saved.todo === 'object') state.todo = { ...state.todo, ...saved.todo };
  if (saved.clips && typeof saved.clips === 'object') state.clips = { ...state.clips, ...saved.clips };
  if (saved.inbox && typeof saved.inbox === 'object') state.inbox = { ...state.inbox, ...saved.inbox };
  if (saved.files && typeof saved.files === 'object') state.files = { ...state.files, ...saved.files };
  state.snippetsWindow = { open: saved.snippetsWindow?.open === true };
  state.usage = savedUsage(saved.usage);
  if (Array.isArray(saved.teamRows?.unfolded)) state.teamRows = { unfolded: saved.teamRows.unfolded.filter((/** @type {unknown} */ id) => typeof id === 'string') };
  state.teamSizes = savedHeights(saved.teamSizes);
  state.teamFolds = savedFolds(saved.teamFolds);
  // Checked as it's read (js/focussiderules.js).
  if (saved.chatSides && typeof saved.chatSides === 'object') state.chatSides = { ...saved.chatSides };
  // Checked as it's read too (js/agenticbarrules.js).
  if (saved.agenticBar && typeof saved.agenticBar === 'object') state.agenticBar = { ...saved.agenticBar };
  Object.assign(state, withActivity(state.chatSides, state.agenticBar, state.settings.interface.focusChatSides));
  state.newMenuPins = Array.isArray(saved.newMenuPins) ? [...new Set(saved.newMenuPins.filter((/** @type {unknown} */ pin) => typeof pin === 'string'))] : [];
  const schedules = saved.schedules;
  if (Array.isArray(schedules?.list)) {
    state.schedules = { open: schedules.open === true, list: schedules.list, runs: schedules.runs ?? [], boxHeights: savedHeights(schedules.boxHeights) };
  }
}

/**
 * What was told of the limits, as saved: only whole entries.
 * @param {any} saved
 * @returns {typeof state.usage}
 */
function savedUsage(saved) {
  const told = Object.entries(saved?.told ?? {}).filter(([, t]) => [t?.resetsAt, t?.used, t?.told].every(Number.isFinite));
  const news = (Array.isArray(saved?.news) ? saved.news : []).filter((/** @type {any} */ n) => typeof n?.title === 'string' && typeof n.detail === 'string' && Number.isFinite(n.at));
  return { told: Object.fromEntries(told), news };
}

/**
 * Heights as saved, by name (the Schedules window's boxes, a team run's page): only numbers above nothing.
 * @param {unknown} saved
 * @returns {Record<string, number>}
 */
function savedHeights(saved) {
  if (!saved || typeof saved !== 'object') return {};
  return Object.fromEntries(Object.entries(saved).filter(([, h]) => typeof h === 'number' && Number.isFinite(h) && h > 0));
}

/**
 * Team runs' folds as saved, by run: what isn't a yes or no is as usual. Earlier versions folded only Tasks by
 * themselves and saved that as `auto`.
 * @param {unknown} saved
 * @returns {Record<string, TeamFold>}
 */
function savedFolds(saved) {
  if (!saved || typeof saved !== 'object') return {};
  const fold = (/** @type {any} */ f) => /** @type {TeamFold} */ (Object.fromEntries(Object.entries(TEAM_FOLD_USUAL)
    .map(([key, usual]) => [key, typeof f[key] === 'boolean' ? f[key] : usual])));
  const renamed = (/** @type {any} */ f) => ({ autoTasks: f.auto, ...f });
  return Object.fromEntries(Object.entries(saved).filter(([, f]) => f && typeof f === 'object').map(([run, f]) => [run, fold(renamed(f))]));
}

/** The saved sidebar without its list's filter, which versions before its choices became groups saved. @param {any} saved @returns {Partial<SidebarState>} */
function savedSidebar(saved) {
  const sidebar = { ...saved };
  delete sidebar.filter;
  return sidebar;
}

/**
 * Restores saved state (workspaces.json, as serialize wrote it). Returns false when there was nothing usable, so the
 * caller creates a default.
 * @param {any} saved
 */
export function restore(saved) {
  if (!saved || saved.version !== 1) {
    state.tags = SUGGESTED_TAGS.map(([name, color]) => ({ name, color }));
    // A new installation: the title bar's buttons start on the left, New terminal and the splits first (js/toolbar.js).
    state.toolbar = { ...FRESH_PLACE };
    state.toolPlaces = { [TERMINAL_GROUP]: { ...FRESH_PLACE } };
    return false;
  }
  // Tags, sidebar settings and the Notepad survive even when every workspace was closed.
  state.tags = Array.isArray(saved.tags) ? saved.tags : [];
  if (Array.isArray(saved.notepad?.pages)) {
    const pages = saved.notepad.pages.filter((/** @type {any} */ p) => typeof p?.id === 'string' && typeof p.text === 'string');
    state.notepad = { ...saved.notepad, pages, activeId: pages.some((/** @type {NotepadPage} */ p) => p.id === saved.notepad.activeId) ? saved.notepad.activeId : pages[0]?.id ?? null };
  }
  restorePanels(saved);
  state.windowPlaces = Object.fromEntries(Object.entries(saved.windowPlaces ?? {})
    .filter(([key, p]) => [p?.x, p?.y, p?.w, p?.h].every(n => Number.isFinite(n))
      // A terminal's window's place goes with the terminal.
      && (!key.startsWith(TAB_WINDOW) || (saved.tabs ?? []).some((/** @type {any} */ t) => TAB_WINDOW + t.id === key))));
  // A terminal's window's pin goes with the terminal, as its place.
  state.windowsOnTop = Object.fromEntries(Object.keys(saved.windowsOnTop ?? {})
    .filter(key => !key.startsWith(TAB_WINDOW) || (saved.tabs ?? []).some((/** @type {any} */ t) => TAB_WINDOW + t.id === key))
    .map(key => [key, /** @type {true} */ (true)]));
  state.sidebar = { ...state.sidebar, ...savedSidebar(saved.sidebar) };
  state.recentDirs = Array.isArray(saved.recentDirs) ? saved.recentDirs.filter((/** @type {unknown} */ d) => typeof d === 'string').slice(0, MAX_RECENT_DIRS) : [];
  if (!Array.isArray(saved.workspaces) || !saved.workspaces.length) return false;
  for (const t of saved.tabs ?? []) {
    state.tabs.set(t.id, { ...t, tags: t.tags ?? [], attention: false, startedAt: Date.now(), view: null, restored: true });
  }
  state.workspaces = saved.workspaces.map((/** @type {Workspace} */ w) => ({ ...w, root: tidyGroups(withoutPreview(w.root)) }));
  // Drop leaves whose tab is missing, so a damaged file can't break a layout.
  for (const ws of state.workspaces) {
    for (const leaf of [...leaves(ws.root)]) if (!state.tabs.has(leaf.tabId)) detachLeaf(ws, leaf.tabId);
    if (!ws.focusId || !state.tabs.has(ws.focusId)) ws.focusId = firstShown(ws)?.id ?? null;
    restoreTools(ws, state.notepad.pages.map(page => page.id));
    // Stacking (one column of title bars) gave way to tabs: a stacked workspace opens with its terminals as tabs.
    if (ws.stacked) {
      const all = tabsOf(ws);
      if (all.length > 1) ws.root = { kind: NODE.tabs, items: all.map(t => ({ kind: NODE.leaf, tabId: t.id })), active: ws.focusId ?? all[0].id };
      delete ws.stacked;
    }
  }
  for (const [id, tab] of state.tabs) {
    if (!state.workspaces.some(ws => findLeaf(ws, id))) state.tabs.delete(id);
    else tab.wsId = /** @type {Workspace} */ (state.workspaces.find(ws => findLeaf(ws, id))).id;
  }
  state.activeId = wsById(saved.activeId) ? saved.activeId : state.workspaces[0].id;
  return true;
}
