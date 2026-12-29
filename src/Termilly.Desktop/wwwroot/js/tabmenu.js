// @ts-check
// A terminal's menu: on its header's name (js/titlepins.js), a right-click on the header, and its row in the sidebar.

import { state, emit, persist, profileOf, isSsh, EVENTS } from './store.js';
import { showMenu, SEPARATOR } from './popups.js';
import { ICONS, keysHtml } from './ui.js';
import { closeTab, moveTab, detachTab, attachTab, setAsideTab, DETACH_LABEL, ATTACH_LABEL, SET_ASIDE_LABEL, SET_ASIDE_TITLE } from './panes.js';
import { isBroadcasting, startBroadcast, stopBroadcast, openCompose, BROADCAST_SCOPE } from './broadcast.js';
import { copyLastOutput, commandLog } from './commands.js';
import { setAlert, ALERT } from './triggers.js';
import { serialMenuItems } from './serial.js';
import { toggleFiles } from './filepanel.js';
import { hasFiles } from './filepaths.js';
import { openCleanup } from './worktree.js';
import { BRANCH_ICON, BRANCH_MARK, branchIcon, scaleOf } from './branchicon.js';
import { openTodo, terminalList, markedList } from './todo.js';
import { editHostNote, profileNote } from './notes.js';
import { saveAsSnippet } from './snippets.js';
import { openSnippetPick } from './snippetpick.js';
import { portsOf, openPort, gitPlaceOf } from './gitstatus.js';
import { openViewer } from './viewer.js';
import { togetherMenuItems } from './together.js';
import { editAttach, canStartOver, startOverLabel, startOver } from './reconnect.js';
import { remoteMenuItems } from './remotehost.js';
import { openNewWorkspace } from './newworkspace.js';
import { beginRename, RENAME_IN } from './rename.js';
import { openTagPicker } from './tagpicker.js';
import { systemClipboard } from './sysclipboard.js';
import { isMinimal, paneBarItem } from './panebar.js';
import { gripItem } from './panegrip.js';
import { lineInfoMenuItems } from './lineinfo.js';
import { allowEverythingItems } from './allowmark.js';
import { taskNameItems } from './taskname.js';
import { viewEntries } from './compact.js';
import { chatMenuItems } from './chatcopymenu.js';
import { openPrompts, hasPrompts, PROMPTS_TITLE } from './myprompts.js';
import { withPins, PIN_PLACE, DETACH_ENTRY } from './titlepins.js';
import { rowPinsItem } from './rowpins.js';
/** How many of the last commands "Open output in viewer" lists, and how much of each it shows. */
const RECENT_COMMANDS = 12;
const COMMAND_LABEL = 60;
/** What a command's entry says when its line wasn't recorded. */
const UNNAMED_COMMAND = 'command';

/**
 * Opens its tag picker under its title bar, which shows no tags: the sidebar does.
 * @param {Tab} tab
 */
export function openTerminalTags(tab) {
  openTagPicker(tab, /** @type {TabView} */ (tab.view).header);
}

/** Menu labels written in more than one menu (the sidebar's workspace menu has its own). */
export const RENAME_LABEL = 'Rename';
export const NOTE_LABEL = 'To do';
export const GIT_LABEL = 'Git';



/** @typedef {import('./popups.js').MenuEntry} MenuEntry */
/** @typedef {import('./popups.js').MenuItem} MenuItem */

/** A workspace's swatch, which Settings › Appearance › Layout can hide (js/workspacelook.js); a tag's always shows. */
const WORKSPACE_SWATCH = 'workspace-swatch';

/**
 * A submenu entry's swatch in a workspace's or tag's colour.
 * @param {string} color
 * @param {string} [kind] another class for it (WORKSPACE_SWATCH)
 */
const swatch = (color, kind = '') => `<span class="ws-swatch ${kind}" style="background:${color}"></span>`;

/**
 * @param {Tab} tab
 * @param {import('./popups.js').Anchor} at
 * @param {string} [from] RENAME_IN: where it was opened, where Rename edits the name
 */
export function openTabMenu(tab, at, from = RENAME_IN.header) {
  const now = () => withPins(PIN_PLACE.terminal, foldedEntries(tab, from));
  showMenu(now(), at, { beyond: true, again: now });
}

/**
 * What a terminal's menu has now; its title bar's pinned buttons are among them.
 * @param {Tab} tab
 * @param {string} [from] RENAME_IN: where Rename edits the name
 * @returns {MenuEntry[]}
 */
export const tabMenuEntries = (tab, from = RENAME_IN.header) => [...firstItems(tab, from), ...moreItems(tab), SEPARATOR, ...endItems(tab)];

/** What the line over a terminal menu's middle says. */
const FOLD_LABEL = Object.freeze({ more: 'More', less: 'Less' });

/**
 * Its entries with the line that shows or hides the middle ones, for every terminal (state.paneBar.menuFolded).
 * @param {Tab} tab
 * @param {string} from
 * @returns {MenuEntry[]}
 */
function foldedEntries(tab, from) {
  const first = firstItems(tab, from);
  // The fold is the line there: an agent's own entries end with one.
  if (first.at(-1) === SEPARATOR) first.pop();
  const folds = !!state.paneBar.menuFolded;
  /** @type {MenuEntry} */
  const fold = {
    label: folds ? FOLD_LABEL.more : FOLD_LABEL.less, icon: folds ? ICONS.chevronDown : ICONS.chevronUp, folds,
    action: () => {
      state.paneBar = { ...state.paneBar, menuFolded: !folds || undefined };
      persist();
    },
  };
  return [...first, fold, ...(folds ? [] : /** @type {MenuEntry[]} */ ([...moreItems(tab), SEPARATOR])), ...endItems(tab)];
}

/**
 * Its name, how its agent shows, and its chat.
 * @param {Tab} tab
 * @param {string} from
 * @returns {MenuEntry[]}
 */
const firstItems = (tab, from) => [...nameItems(tab, from), ...viewEntries(tab), ...promptItems(tab), ...chatMenuItems(tab)];

/**
 * What More shows.
 * @param {Tab} tab
 * @returns {MenuEntry[]}
 */
function moreItems(tab) {
  return [
    moveItem(tab),
    tab.detached
      ? { id: 'attach', label: ATTACH_LABEL, icon: ICONS.attach, action: () => attachTab(tab) }
      : { id: DETACH_ENTRY, label: DETACH_LABEL, icon: ICONS.detach, action: () => detachTab(tab) },
    ...keepingItems(tab),
    ...lineInfoMenuItems(tab),
    ...serialMenuItems(tab),
    ...toolItems(tab),
    ...commandItems(tab),
    ...togetherMenuItems(tab),
    { id: 'runSnippet', label: 'Run snippet', icon: ICONS.snippet, action: () => openSnippetPick() },
    ...snippetItems(tab),
    alertItem(tab),
    alwaysNotifyItem(tab),
    ...taskNameItems(tab),
    ...allowEverythingItems(tab),
    broadcastItem(tab),
    // The id the termilly command and the MCP server take (--pane), to copy into a script.
    {
      id: 'terminalId', label: `Terminal ID: ${tab.id}`, icon: ICONS.hash,
      submenu: () => [
        { label: 'Copy to clipboard', icon: ICONS.copy, action: () => systemClipboard().writeText(tab.id) },
      ],
    },
    // A terminal in a window of its own has that window's title bar.
    ...(tab.detached ? [] : [gripItem()]),
    // Minimal's name line or bar picks its parts here (a terminal in a window of its own keeps the Normal header).
    ...(isMinimal() && !tab.detached ? [paneBarItem()] : []),
  ];
}

/**
 * Starting it over, hiding and closing it.
 * @param {Tab} tab
 * @returns {MenuEntry[]}
 */
function endItems(tab) {
  return [
    // A session that stalled with its connection up (a frozen btop): the same profile again, here (issue #114).
    ...(canStartOver(tab) ? [{ id: 'startOver', label: startOverLabel(tab), title: 'End what runs here and start it again, the output kept', action: () => startOver(tab) }] : []),
    { id: 'hide', label: SET_ASIDE_LABEL, icon: ICONS.setAside, title: SET_ASIDE_TITLE, action: () => setAsideTab(tab) },
    { label: 'Close', icon: ICONS.cross, hint: keysHtml('Ctrl Shift W'), action: () => closeTab(tab) },
  ];
}

/**
 * What was typed to its agents, under its title bar (or the button pinned there).
 * @param {Tab} tab
 * @returns {MenuEntry[]}
 */
function promptItems(tab) {
  const header = tab.view?.header;
  return header && hasPrompts(tab) ? [{ id: 'prompts', label: 'My prompts', title: PROMPTS_TITLE, icon: ICONS.prompts, action: (at = header) => openPrompts(tab, at) }] : [];
}

/**
 * Its news goes to the notification center even while it's in focus, whatever Settings › Notifications says.
 * @param {Tab} tab
 * @returns {MenuItem}
 */
const alwaysNotifyItem = tab => ({
  id: 'alwaysSend', label: 'Always send notifications', icon: ICONS.bell, checked: !!tab.alwaysNotify,
  action: () => {
    tab.alwaysNotify = !tab.alwaysNotify || undefined;
    emit(EVENTS.tab, tab);
    persist();
  },
});

/**
 * Saving the last command as a snippet, when there is one.
 * @param {Tab} tab
 * @returns {MenuEntry[]}
 */
function snippetItems(tab) {
  const command = tab.lastCommand?.command;
  return command ? [{ id: 'saveSnippet', label: 'Save the last command as a snippet', icon: ICONS.snippet, action: () => saveAsSnippet(command) }] : [];
}

/**
 * Its name, tags and notes (its own, and its SSH host's).
 * @param {Tab} tab
 * @param {string} from
 * @returns {MenuEntry[]}
 */
function nameItems(tab, from) {
  return [
    { id: 'rename', label: RENAME_LABEL, icon: ICONS.rename, hint: keysHtml('Ctrl Shift R'), action: () => beginRename(tab, from) },
    {
      id: 'tags', label: 'Tags', icon: ICONS.tag,
      action: () => openTerminalTags(tab),
    },
    { id: 'todo', label: NOTE_LABEL, icon: ICONS.todo, action: from => openTodo((from && markedList(tab)) || terminalList(tab)) }, // from its pinned button: the list with something in it
    ...(isSsh(tab)
      ? [{ id: 'hostNote', label: `${profileNote(tab) ? 'Edit note' : 'Note'} on ${/** @type {SessionProfile} */ (profileOf(tab)).name}`, icon: ICONS.ssh, action: () => editHostNote(tab.profile) }] : []),
    ...(from === RENAME_IN.sidebar ? [rowPinsItem()] : []),
  ];
}

/**
 * @param {Tab} tab
 * @returns {MenuItem}
 */
function moveItem(tab) {
  return {
    id: 'move', label: 'Move to workspace', icon: ICONS.move,
    submenu: () => [
      ...state.workspaces.filter(ws => ws.id !== tab.wsId).map(ws => ({ label: ws.name, icon: swatch(ws.color, WORKSPACE_SWATCH), action: () => moveTab(tab, ws.id) })),
      ...(state.workspaces.length > 1 ? /** @type {MenuEntry[]} */ ([SEPARATOR]) : []),
      { label: 'New workspace', icon: ICONS.plus, action: () => openNewWorkspace({ moveTab: tab }) },
    ],
  };
}

/**
 * What's kept of it: history after it closes.
 * @param {Tab} tab
 * @returns {MenuEntry[]}
 */
function keepingItems(tab) {
  return [
    {
      id: 'keepHistory', label: 'Keep in history after closing', icon: ICONS.history, checked: !tab.noHistory,
      action: () => {
        tab.noHistory = !tab.noHistory;
        emit(EVENTS.tab, tab);
        persist();
      },
    },
  ];
}

/**
 * What it can open: its worktree's clean-up, the assistant, SSH's options, its files, changed files, git.
 * @param {Tab} tab
 * @returns {MenuEntry[]}
 */
function toolItems(tab) {
  const ssh = isSsh(tab);
  return [
    ...(tab.worktree ? [{ id: 'cleanUpWorktree', label: 'Clean up worktree', action: () => openCleanup(tab) }] : []),
    ...(ssh ? [{ id: 'afterReconnecting', label: 'After reconnecting', action: () => editAttach(tab) }] : []),
    ...remoteMenuItems(tab),
    ...(hasFiles(tab) ? [{ id: 'openFiles', label: 'Files', icon: ICONS.folder, hint: keysHtml('Ctrl Shift L'), action: () => toggleFiles(tab) }] : []),
    ...(state.settings.changes.enabled && tab.changes?.length
      ? [{ id: 'changedFiles', label: 'Files Claude changed', icon: ICONS.diff, action: () => emit(EVENTS.openChangedFiles, { tab, anchor: /** @type {TabView} */ (tab.view).header }) }] : []),
    ...gitItems(tab),
  ];
}

/**
 * Git for its repository: on the server, as its integration reported it, or here.
 * @param {Tab} tab
 * @returns {MenuEntry[]}
 */
function gitItems(tab) {
  const git = { id: 'git', label: GIT_LABEL, icon: branchIcon(BRANCH_ICON.terminalMenu, BRANCH_MARK.none, scaleOf(/** @type {TabView | undefined} */ (tab.view)?.header)), hint: keysHtml('Ctrl Shift G') };
  const place = gitPlaceOf(tab);
  return place ? [{ ...git, action: () => emit(EVENTS.openGit, place) }] : [];
}

/**
 * Its commands' output (copied, or in the viewer), and the ports its programs listen on.
 * @param {Tab} tab
 * @returns {MenuEntry[]}
 */
function commandItems(tab) {
  const log = commandLog(tab);
  return [
    ...(tab.lastCommand ? [{ id: 'copyOutput', label: 'Copy the last command’s output', icon: ICONS.copy, action: () => copyLastOutput(tab) }] : []),
    ...(tab.running || tab.lastCommand ? [{
      id: 'openOutput', label: tab.running ? 'Open the running command’s output' : 'Open output in viewer', icon: ICONS.terminal,
      ...(log.length > 1 && !tab.running
        ? { submenu: () => [...log].reverse().slice(0, RECENT_COMMANDS).map(run => ({ label: (run.command || UNNAMED_COMMAND).trim().slice(0, COMMAND_LABEL), hint: run.exitCode ? `<span class="menu-current">exit ${run.exitCode}</span>` : '', action: () => openViewer(tab, run) })) }
        : { action: () => openViewer(tab) }),
    }] : []),
    ...(portsOf(tab).length ? [{
      id: 'ports', label: 'Ports', icon: ICONS.port,
      submenu: () => portsOf(tab).flatMap(port => [
        { label: `Open http://localhost:${port}`, action: () => openPort(port) },
        { label: `Copy http://localhost:${port}`, action: () => systemClipboard().writeText(`http://localhost:${port}`) },
      ]),
    }] : []),
  ];
}

/**
 * @param {Tab} tab
 * @returns {MenuItem}
 */
function alertItem(tab) {
  return {
    id: 'alert', label: 'Alert me', icon: ICONS.bell,
    submenu: () => [
      { label: 'When the running command finishes', checked: !!tab.alerts?.finish, action: () => setAlert(tab, ALERT.finish) },
      { label: 'When it’s quiet for 30 seconds', checked: !!tab.alerts?.quiet, action: () => setAlert(tab, ALERT.quiet) },
      { label: 'When it prints something', checked: !!tab.alerts?.output, action: () => setAlert(tab, ALERT.output) },
    ],
  };
}

/**
 * @param {Tab} tab
 * @returns {MenuItem}
 */
function broadcastItem(tab) {
  const shortcut = keysHtml('Ctrl Shift I');
  return {
    id: 'broadcast', label: 'Broadcast input', icon: ICONS.broadcast,
    submenu: () => isBroadcasting()
      ? [
        { label: 'Compose', action: openCompose },
        { label: 'Stop broadcasting', hint: shortcut, action: stopBroadcast },
      ]
      : [
        { label: 'To this workspace', hint: shortcut, action: () => startBroadcast(BROADCAST_SCOPE.workspace, tab) },
        ...state.tags.filter(t => [...state.tabs.values()].some(x => x.tags.includes(t.name))).map(t => ({
          label: `To terminals tagged ${t.name}`, icon: swatch(t.color), action: () => startBroadcast(`tag:${t.name}`, tab),
        })),
        { label: 'To terminals I pick', action: () => startBroadcast(BROADCAST_SCOPE.selected, tab) },
      ],
  };
}
