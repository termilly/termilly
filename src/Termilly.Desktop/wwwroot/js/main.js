// @ts-check
// Start-up, host messages, shortcuts, the shell menu and window chrome.

import { PAGE, HOST } from './protocol.js';
import { send, onHost } from './host.js';
import './macwindow.js';
import './browsermenu.js';
import './workspacelook.js';
import './menulook.js';
import {
  state, restore, newId, emit, saveNow, WORKSPACE_COLORS, agentChanged, markSeen, GROUPS, EVENTS, SPLIT, runsClaude, wsById,
} from './store.js';
import { setWindowState } from './windowshown.js';
import { scriptsLoaded } from './startuplog.js';
import { setFocusRestorer } from './popups.js';
import { setKeyHandler, scheduleFit, clearActivity, keptRunning, holdOpening, openHeld } from './terminals.js';
import { consoleDefaults } from './consolecolors.js';
import { isCovered,
  newTab, closeTab, focusedTab, splitFocused, moveFocus, renderAll, switchWorkspace, restoreFocus, noteOutput, agentReported,
  cycleGroupTab, moveAllToTabs, reopenWindows, setAsideTab, DIRECTION,
} from './panes.js';
import { initSidebar, toggleSidebar } from './sidebar.js';
import { initToolbar } from './toolbar.js';
import { initQuickBar } from './quickbar.js';
import './quickbardrag.js';
import { initMinimal } from './minimal.js';
import './remotepc.js';
import { openPalette, setCommands, openGoTo, openCommandHistory, PALETTE_VIEW } from './palette.js';
import { jumpToPrompt, copyLastOutput } from './commands.js';
import { selectAllShown } from './compact.js';
import { jumpToNext } from './inbox.js';
import { toggleInbox, initInbox } from './inboxpanel.js';
import { askedSince, askedCommand } from './inboxanswered.js';
import './inboxalert.js';
import { applySnapshot, resumeAfterHost } from './snapshot.js';
import { keepEarlierOfOpen } from './earlier.js';
import { toggleCaptures, outputSeen } from './triggers.js';
import { toggleHints } from './hints.js';
import { toggleScratch } from './scratch.js';
import { openGitWindow, openAgentChanges, GIT_BUTTON_ID, gitFolderOf, onServer, openRemoteGitNotice } from './gitwindow.js';
import { toggleFiles, initFiles } from './filepanel.js';
import { toggleNotepad, toggleNotepadFromKeys, initNotepad } from './notepad.js';
import { toggleTodo, initTodo } from './todopanel.js';
import { initTeams } from './teampage.js';
import { renderNewMenu } from './newmenu.js';
import { START_RUN_COMMAND } from './teamcommands.js';
import { NUMBERED_SHORTCUTS } from './newkinds.js';
import './emptyworkspace.js';
import { editTeam } from './teamform.js';
import { SECTION } from './settings/page.js';
import './teamterminals.js';
import './teamalerts.js';
import './todoagent.js';
import './scheduleagent.js';
import './notepadagent.js';
import './agentask.js';
import { openAgentRules } from './agentrules.js';
import { toggleClips, initClips } from './clipboard.js';
import { chordOf, commandOf, keyHint, KEY_ID } from './keymap.js';
import { openNewWorktree } from './worktree.js';
import { openChangedFiles } from './changes.js';
import { openSnippetsWindow, initSnippetsWindow } from './snippetswindow.js';
import { initSchedules, nobodyAsksIn } from './schedules.js';
import { toggleSchedules, initSchedulesWindow } from './scheduleswindow.js';
import { allThemes } from './themes.js';
import { isPreviewOpen, closePreview } from './preview.js';
import { pluginCommands, reloadPlugins } from './plugins.js';
import { startTour, offerTourOnce } from './tour.js';
import { showWhatsNew, offerWhatsNewOnce } from './whatsnew.js';
import './api.js';
import './testdriver.js';
import { exportLayout, importLayout } from './layouts.js';
import { isBroadcasting, startBroadcast, stopBroadcast, openCompose, BROADCAST_SCOPE } from './broadcast.js';
import { cycleWorkspace } from './workspaces.js';

import { snippetCommands, moveWorkspaceSnippets } from './snippets.js';
import { openSnippetPick, toggleSnippetPick } from './snippetpick.js';
import { readWorkspaceRepos } from './reposnippets.js';
import { actionCommands, runActionShortcut } from './actions.js';
import './sshsave.js';
import './weblinks.js';
import { activityLine, stopAllAgents } from './agentline.js';
import './subagents.js';
import './notify.js';
import './phone.js';
import './snippetprompt.js';
// After snippetprompt.js: while `snippet:` keys are held there, autocomplete doesn't see them.
import { toggleSuggestions } from './autocomplete.js';
// After autocomplete.js: Enter its list takes doesn't start a cmd command.
import './cmdcommands.js';
import './cost.js';
import './quit.js';
import './gitstatus.js';
import { openViewer } from './viewer.js';
import { openRecordings, openRewind } from './replay.js';
import { handleExit as handleSshExit } from './reconnect.js';
import { openAttach } from './tmux.js';
import { applySettings, toggleSettings, toggleTheme, settingEntries, openSetting } from './settings.js';
import { updateHeader } from './header.js';
import './statusbar.js';
import './planrefresh.js';
import { beginRename } from './rename.js';
import { closeByHand } from './closeterminal.js';
import { TAG_BUTTON } from './tabmenu.js';
import { openTagPicker } from './tagpicker.js';
import { keysHtml } from './ui.js';
import { updateSettings, DEFAULT_FONT_SIZE, DEFAULT_ZOOM, MIN_ZOOM, MAX_ZOOM, ZOOM_STEP } from './preferences.js';
import { openNewWorkspace } from './newworkspace.js';
import { remoteGit } from './remotehost.js';
import { AGENT_KIND, AGENT_STATE, SETTING_VALUES, WINDOW_ACTION } from './constants.js';
import { recordReport } from './agentturns.js';
import { inEachDocument } from './windows.js';
import { rememberSession, recordPrompt } from './myprompts.js';
import './tooltips.js';
import { outputArrived } from './reprint.js';
import { byId, find, targetOf, WORKSPACE_ID, TITLEBAR_ID } from './dom.js';
import { loadBackdropInfo } from './backgrounds.js';

/** @typedef {import('./protocol.js').Host_agent_1} Host_agent_1 */

/** The choices of the settings used here (C#'s SettingValues). */
const { restoreSession, theme } = SETTING_VALUES;

/** The name of the first workspace, made when there is nothing to restore. */
const FIRST_WORKSPACE_NAME = 'workspace';
const LOADER_ID = 'loader';
/** The start of a digit key's code (Digit1), before the digit. */
const DIGIT_CODE = 'Digit';
/** The keys that zoom in and out with Ctrl, and split with Alt+Shift (by their codes: = and -, and the keypad's). */
const PLUS_KEYS = ['Equal', 'NumpadAdd'];
/** The keys that reset the size with Ctrl (and Shift): 0, and the keypad's. */
const ZERO_KEYS = ['Digit0', 'Numpad0'];

/**
 * The whole app a step bigger or smaller, within its range.
 * @param {number} step
 */
const zoomBy = step => updateSettings(GROUPS.interface, {
  zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (state.settings.interface.zoom ?? DEFAULT_ZOOM) + step)),
});
const MINUS_KEYS = ['Minus', 'NumpadSubtract'];
/**
 * The direction moveFocus takes for each arrow key (panes.js).
 * @type {Readonly<Record<string, string>>}
 */
const ARROWS = Object.freeze({ ArrowLeft: DIRECTION.left, ArrowRight: DIRECTION.right, ArrowUp: DIRECTION.up, ArrowDown: DIRECTION.down });
/** The maximize button's title while the window is maximized. */
const RESTORE_LABEL = 'Restore';
/** How long the palette keeps its list of settings before building it again. */
const SETTING_CACHE_MS = 5000;
/** How long after the focused terminal's first output the page shows (so the prompt has painted). */
const READY_PAINT_MS = 150;
/** The longest the page waits for that before it shows anyway. */
const READY_AT_MOST_MS = 5000;

setFocusRestorer(restoreFocus);


/** Ctrl+Shift+D and the palette commands for the change preview (Settings › Change preview). */
const changeShortcutOn = () => state.settings.changes.enabled && state.settings.changes.shortcut;

// ---- Commands (buttons, shortcuts and the search palette) ----

/**
 * The focused terminal, for a command that changes it: none while a page covers it (a team run's), so a shortcut
 * pressed there doesn't close or change a terminal out of sight.
 */
const terminalInSight = () => (isCovered() ? null : focusedTab());

/** @param {Tab | null} tab */
const closeIfAny = tab => { if (tab) closeByHand(tab); };
/** @param {Tab | null} tab */
const renameIfAny = tab => { if (tab) beginRename(tab); };
/**
 * Broadcast to the workspace from a terminal, or stops it.
 * @param {Tab | null} tab
 */
function toggleBroadcast(tab) {
  if (isBroadcasting()) stopBroadcast(); else if (tab) startBroadcast(BROADCAST_SCOPE.workspace, tab);
}

/** The app's commands, by name (a data-command button names one). */
const commands = {
  newTerminal: () => newTab(),
  splitRight: () => splitFocused(SPLIT.row),
  splitDown: () => splitFocused(SPLIT.column),
  closeTerminal: () => closeIfAny(terminalInSight()),
  setAsideTerminal: () => { const tab = terminalInSight(); if (tab) setAsideTab(tab); },
  renameTerminal: () => renameIfAny(terminalInSight()),
  tagTerminal: () => {
    const tab = terminalInSight();
    if (tab) {
      openTagPicker(tab, /** @type {Element} */ (/** @type {TabView} */ (tab.view).header.querySelector(TAG_BUTTON)));
    }
  },
  newWorkspace: () => openNewWorkspace(),
  toggleSidebar,
  search: () => openPalette(),
  goTo: () => openGoTo(),
  commandHistory: () => openCommandHistory(),
  previousPrompt: () => jumpToPrompt(focusedTab(), -1),
  nextPrompt: () => jumpToPrompt(focusedTab(), 1),
  copyLastOutput: () => copyLastOutput(focusedTab()),
  recentlyClosed: () => openPalette({ filter: PALETTE_VIEW.closed }),
  fontLarger: () => updateSettings(GROUPS.terminal, { fontSize: state.settings.terminal.fontSize + 1 }),
  fontSmaller: () => updateSettings(GROUPS.terminal, { fontSize: state.settings.terminal.fontSize - 1 }),
  fontReset: () => updateSettings(GROUPS.terminal, { fontSize: DEFAULT_FONT_SIZE }),
  // The whole app, text, icons and terminals together (its host zooms every window).
  zoomIn: () => zoomBy(ZOOM_STEP),
  zoomOut: () => zoomBy(-ZOOM_STEP),
  zoomReset: () => updateSettings(GROUPS.interface, { zoom: DEFAULT_ZOOM }),
  settings: () => toggleSettings(),
  toggleTheme,
  inbox: () => toggleInbox(),
  broadcastWorkspace: () => toggleBroadcast(focusedTab()),
  nextNeedingMe: () => jumpToNext(),
};

reloadPlugins();

setCommands(() => [
  ...pluginCommands(),
  { label: 'New terminal', keywords: 'tab shell open', hint: keyHint(KEY_ID.newTerminal), run: commands.newTerminal },
  ...state.profiles.map((p, i) => ({
    label: `New ${p.name} terminal`, keywords: `${p.description} shell`, hint: i < NUMBERED_SHORTCUTS ? keysHtml(`Ctrl Shift ${i + 1}`) : '',
    run: () => newTab({ profile: p.id }),
  })),
  { label: 'Split right', keywords: 'pane vertical', hint: keyHint(KEY_ID.splitRight), run: commands.splitRight },
  { label: 'Split down', keywords: 'pane horizontal', hint: keyHint(KEY_ID.splitDown), run: commands.splitDown },
  { label: 'Rename terminal', keywords: 'tab name title', hint: keyHint(KEY_ID.renameTerminal), run: commands.renameTerminal },
  { label: 'Tag terminal', keywords: 'label tags', run: commands.tagTerminal },
  { label: 'Close terminal', keywords: 'tab kill', hint: keyHint(KEY_ID.closeTerminal), run: commands.closeTerminal },
  { label: 'Hide terminal', keywords: 'set aside park keep later pause minimize', run: commands.setAsideTerminal },
  { label: 'New workspace', keywords: 'project group', hint: keyHint(KEY_ID.newWorkspace), run: commands.newWorkspace },
  { label: 'Toggle workspace sidebar', keywords: 'navigator hide show rail', hint: keyHint(KEY_ID.toggleSidebar), run: commands.toggleSidebar },
  { label: 'Agents: next terminal that needs me', keywords: 'inbox waiting attention jump claude', hint: keyHint(KEY_ID.nextNeedingMe), run: () => setTimeout(commands.nextNeedingMe) },
  { label: 'Open the notification center', keywords: 'inbox needs me waiting attention notifications agents', hint: keyHint(KEY_ID.inbox), run: () => setTimeout(commands.inbox) },
  { label: 'Broadcast input to this workspace (on / off)', keywords: 'multiple terminals send all sync', hint: keyHint(KEY_ID.broadcastWorkspace), run: () => setTimeout(commands.broadcastWorkspace) },
  { label: 'Broadcast: compose and send', keywords: 'multiple terminals send all multi-line', run: () => setTimeout(openCompose) },
  { label: 'Go to workspace, folder or host', keywords: 'open project switch recent directory ssh fuzzy', hint: keyHint(KEY_ID.goTo), run: () => setTimeout(commands.goTo) },
  { label: 'Command history', keywords: 'commands ran failed exit code search', hint: keyHint(KEY_ID.commandHistory), run: () => setTimeout(commands.commandHistory) },
  { label: 'Copy the last command’s output', keywords: 'clipboard result', run: commands.copyLastOutput },
  { label: 'Stop all agents in this workspace', keywords: 'interrupt escape claude codex halt', run: () => setTimeout(() => stopAllAgents()) },
  { label: 'Open the last command’s output in a viewer', keywords: 'output viewer filter follow log json grep tail', run: () => setTimeout(() => openViewer(focusedTab())) },
  { label: 'Open a recording', keywords: 'replay asciicast cast asciinema recording play', run: () => setTimeout(openRecordings) },
  { label: 'Rewind this terminal', keywords: 'replay instant back history screen earlier', run: () => setTimeout(() => focusedTab() && openRewind(/** @type {Tab} */ (focusedTab()))) },
  { label: 'Attach tmux', keywords: 'tmux control mode -CC attach session server remote panes windows wsl ssh', run: () => setTimeout(openAttach) },
  { label: 'Run a snippet or task', keywords: 'snippets saved commands run snippet macro button bar vs code tasks repo', hint: keyHint(KEY_ID.snippets), run: () => setTimeout(openSnippetPick) },
  { label: 'Schedules', keywords: 'schedule cron timer run on time report recurring nightly', hint: keyHint(KEY_ID.schedules), run: () => setTimeout(toggleSchedules) },
  { label: 'Copy Claude Code’s allowed commands to Codex', keywords: 'permissions rules allow approve approved codex claude share sync same agents', run: () => setTimeout(openAgentRules) },
  { label: 'Manage snippets', keywords: 'snippets explorer window edit new delete saved commands', run: () => setTimeout(openSnippetsWindow) },
  { label: 'Previous prompt', keywords: 'scroll jump command', hint: keyHint(KEY_ID.previousPrompt), run: commands.previousPrompt },
  { label: 'Next prompt', keywords: 'scroll jump command', hint: keyHint(KEY_ID.nextPrompt), run: commands.nextPrompt },
  { label: 'Export this workspace’s layout', keywords: 'save yaml file share project termilly.yml', run: () => exportLayout(state.workspaces.find(w => w.id === state.activeId)) },
  { label: 'Import a workspace layout', keywords: 'open yaml file project termilly.yml', run: importLayout },
  { label: 'Keyboard hints: open links, copy paths and hashes', keywords: 'url link path hash copy open hints', hint: keyHint(KEY_ID.hints), run: () => setTimeout(toggleHints) },
  { label: 'Scratch terminal (floating, on / off)', keywords: 'floating quick temporary popup', hint: keyHint(KEY_ID.scratch), run: () => setTimeout(toggleScratch) },
  { label: 'Git: changes and history', keywords: 'git status diff log commits branches repository staged', hint: keyHint(KEY_ID.git), run: () => setTimeout(openGitHere) },
  { label: 'Move this workspace’s terminals to tabs', keywords: 'tabs group stack stacked accordion collapse panes too many', run: () => moveAllToTabs(state.workspaces.find(w => w.id === state.activeId)) },
  { label: 'Files of this terminal (on / off)', keywords: 'files folder explorer browse sftp upload download remote scp', hint: keyHint(KEY_ID.files), run: () => setTimeout(() => toggleFiles()) },
  { label: 'New team', keywords: 'agent team create make', run: () => setTimeout(() => {
    editTeam('');
    emit(EVENTS.openSettings, SECTION.teams);
  }) },
  START_RUN_COMMAND,
  { label: 'Notepad (on / off)', keywords: 'notes notepad write jot scratch text memo pad', hint: keyHint(KEY_ID.notepad), run: () => setTimeout(toggleNotepad) },
  { label: 'To do (on / off)', keywords: 'todo tasks task list notes checklist work issue', hint: keyHint(KEY_ID.todo), run: () => setTimeout(toggleTodo) },
  { label: 'Take the tour', keywords: 'tour help guide introduction tutorial walkthrough start learn', run: () => setTimeout(startTour) },
  { label: 'What’s new', keywords: 'whats new changelog release notes update version changes', run: () => setTimeout(showWhatsNew) },
  { label: 'Quit Termilly', keywords: 'exit close quit stop tray', run: () => send(PAGE.window, { action: WINDOW_ACTION.quit }) },
  ...(changeShortcutOn() ? [
    { label: 'Show the files Claude changed here, in the Git window', keywords: 'change preview diff edits claude files last all tree folders agent changes search', hint: keyHint(KEY_ID.agentChanges), run: () => setTimeout(() => openAgentChanges(focusedTab())) },
    { label: 'Show files Claude changed', keywords: 'change preview diff edits claude files list', run: () => setTimeout(() => openChangedFiles()) },
  ] : []),
  { label: 'New agent in worktree', keywords: 'git branch worktree agent claude isolate', run: () => setTimeout(openNewWorktree) },
  { label: 'Show captured lines', keywords: 'triggers errors matches alerts', run: () => setTimeout(() => toggleCaptures()) },
  { label: 'Show recently closed', keywords: 'history reopen restore', run: () => setTimeout(commands.recentlyClosed) },
  { label: 'Settings', keywords: 'preferences options font theme privacy history security', hint: keyHint(KEY_ID.settings), run: () => setTimeout(toggleSettings) },
  { label: 'Switch light / dark theme', keywords: 'appearance colour color mode', run: commands.toggleTheme },
  ...[{ id: theme.system, name: 'System', like: '' }, ...allThemes()].map(t => ({ label: `Theme: ${t.name}`, keywords: `appearance colour color look palette ${t.like ?? ''}`, run: () => updateSettings(GROUPS.interface, { theme: t.id }) })),
  { label: 'Bigger text', keywords: 'font zoom in', hint: keysHtml('Ctrl +'), run: commands.fontLarger },
  { label: 'Smaller text', keywords: 'font zoom out', hint: keysHtml('Ctrl -'), run: commands.fontSmaller },
  { label: 'Reset text size', keywords: 'font zoom', hint: keysHtml('Ctrl 0'), run: commands.fontReset },
  { label: 'Zoom in (app and terminals)', keywords: 'zoom bigger scale ui app font', hint: keysHtml('Ctrl Shift +'), run: commands.zoomIn },
  { label: 'Zoom out (app and terminals)', keywords: 'zoom smaller scale ui app font', hint: keysHtml('Ctrl Shift -'), run: commands.zoomOut },
  { label: 'Reset zoom', keywords: 'zoom scale ui app', hint: keysHtml('Ctrl Shift 0'), run: commands.zoomReset },
  ...snippetCommands(),
  ...actionCommands(),
  // Each setting, last so app commands come first.
  ...cachedSettingEntries().map(s => ({
    label: `Settings: ${s.name}`, keywords: `preferences ${s.sectionLabel} ${s.keywords}`, hint: s.sectionLabel,
    run: () => setTimeout(() => openSetting(s.section, s.name)),
  })),
]);

/**
 * The settings list for the palette, built at most every few seconds (it renders every section).
 * @type {{ at: number, entries: ReturnType<typeof settingEntries> }}
 */
let settingCache = { at: 0, entries: [] };
function cachedSettingEntries() {
  if (Date.now() - settingCache.at > SETTING_CACHE_MS) settingCache = { at: Date.now(), entries: settingEntries() };
  return settingCache.entries;
}

document.addEventListener('click', e => {
  const button = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-command]'));
  if (button) {
    /** @type {Record<string, () => unknown>} */ (commands)[/** @type {string} */ (button.dataset.command)]?.();
  }
});

// ---- Keyboard shortcuts ----
// Plain Ctrl+letter combinations are left to the shell (Ctrl+B, Ctrl+K etc. are line-editing keys there).

/**
 * The Git window on a terminal's repository (else its workspace's).
 * @param {Tab | null} [tab] the focused terminal by default
 */
function openGitHere(tab = focusedTab()) {
  // The terminal's own workspace: a team member's can be shown while another workspace is active.
  const ws = (tab && wsById(tab.wsId)) ?? wsById(state.activeId);
  // Git on the server, over ssh (a remote repository means a terminal).
  const git = remoteGit(tab);
  if (git) openGitWindow(git.root, { remote: /** @type {Tab} */ (tab).id, agent: tab });
  else if (onServer(tab)) openRemoteGitNotice();
  else openGitWindow(gitFolderOf(tab, ws), { agent: tab });
}
byId(GIT_BUTTON_ID).addEventListener('click', () => openGitHere());

/** A terminal's pane, and where it names its terminal (js/panes.js createView). */
const PANE_WITH_TAB = '.pane[data-tab]';

/**
 * The terminal a key was pressed in: the one whose pane holds the keys, wherever it is (a team member's on its run's
 * page or in the run's own window, which its workspace doesn't have in front). Pressed outside any terminal, the
 * active workspace's, unless a page covers it or the key came from another window.
 * @param {KeyboardEvent} e
 * @returns {Tab | null}
 */
function terminalOfKey(e) {
  const target = /** @type {any} */ (e.target);
  const pane = /** @type {HTMLElement | null} */ (target?.closest?.(PANE_WITH_TAB) ?? null);
  if (pane) return state.tabs.get(/** @type {string} */ (pane.dataset.tab)) ?? null;
  // The target may be a document (a window with nothing focused), which has no ownerDocument.
  const doc = target?.ownerDocument ?? target;
  return doc === document ? terminalInSight() : null;
}

/**
 * The terminal to show hints in: only one in this window, where the hints read their keys.
 * @param {KeyboardEvent} e
 */
const hintsTerminal = e => {
  const tab = terminalOfKey(e);
  return tab?.view?.body.ownerDocument === document ? tab : null;
};

/**
 * The terminal a key was pressed in, for a shortcut that changes it (closes, renames, broadcasts from it): one of a
 * workspace's own. A team member's belongs to its run, which closes and names it; Scratch has no workspace.
 * @param {KeyboardEvent} e
 */
const terminalToChange = e => {
  const tab = terminalOfKey(e);
  return tab && !tab.team && wsById(tab.wsId) ? tab : null;
};

/**
 * Whether a key was pressed in the terminal its workspace has in front (or outside any), for a shortcut that works
 * beside it: a split beside a team member's would land beside another terminal.
 * @param {KeyboardEvent} e
 */
const keyOnFocused = e => terminalOfKey(e) === focusedTab();

/**
 * What each shortcut of the keymap does (keymap.js; its keys are Settings › Keyboard's), given the key pressed. One
 * answering false doesn't apply now, and its keys go on to the shell. A shortcut for a terminal acts on the one the
 * key was pressed in.
 * @type {Record<string, (e: KeyboardEvent) => unknown>}
 */
const RUN = {
  [KEY_ID.newTerminal]: commands.newTerminal,
  [KEY_ID.closeTerminal]: e => closeIfAny(terminalToChange(e)), [KEY_ID.renameTerminal]: e => renameIfAny(terminalToChange(e)),
  [KEY_ID.splitRight]: e => void (keyOnFocused(e) && commands.splitRight()), [KEY_ID.splitDown]: e => void (keyOnFocused(e) && commands.splitDown()),
  [KEY_ID.broadcastWorkspace]: e => toggleBroadcast(terminalToChange(e)),
  [KEY_ID.newWorkspace]: commands.newWorkspace, [KEY_ID.toggleSidebar]: commands.toggleSidebar, [KEY_ID.nextNeedingMe]: commands.nextNeedingMe,
  [KEY_ID.inbox]: commands.inbox, [KEY_ID.search]: commands.search, [KEY_ID.commandHistory]: commands.commandHistory,
  [KEY_ID.previousPrompt]: e => jumpToPrompt(terminalOfKey(e), -1), [KEY_ID.nextPrompt]: e => jumpToPrompt(terminalOfKey(e), 1),
  [KEY_ID.goTo]: commands.goTo,
  [KEY_ID.settings]: commands.settings, [KEY_ID.hints]: e => toggleHints(hintsTerminal(e)), [KEY_ID.scratch]: toggleScratch, [KEY_ID.notepad]: toggleNotepadFromKeys, [KEY_ID.todo]: toggleTodo,
  [KEY_ID.schedules]: toggleSchedules, [KEY_ID.clips]: toggleClips, [KEY_ID.snippets]: toggleSnippetPick, [KEY_ID.suggestions]: e => toggleSuggestions(terminalOfKey(e)),
   [KEY_ID.files]: e => toggleFiles(terminalOfKey(e) ?? undefined), [KEY_ID.git]: e => openGitHere(terminalOfKey(e)),
  [KEY_ID.selectAll]: e => selectAllShown(terminalOfKey(e)),
  [KEY_ID.agentChanges]: e => {
    if (!changeShortcutOn()) return false;
    if (isPreviewOpen()) closePreview(); else openAgentChanges(terminalOfKey(e));
    return true;
  },
};

/**
 * Runs the shortcut for a keydown. Returns true when it handled the key.
 * @param {KeyboardEvent} e
 */
function runShortcut(e) {
  const altGr = e.getModifierState?.('AltGraph'); // AltGr arrives as Ctrl+Alt; it types characters
  const alt = e.altKey && !e.ctrlKey;
  const ctrl = e.ctrlKey && !e.shiftKey && !e.altKey;
  const ctrlShift = e.ctrlKey && e.shiftKey && !e.altKey;
  const ctrlAlt = e.ctrlKey && e.altKey && !e.shiftKey && !altGr;

  // The keymap's shortcuts first (Settings › Keyboard); AltGr types characters, so it runs none.
  const id = altGr ? null : commandOf(chordOf(e));
  if (id && RUN[id]?.(e) !== false) return true;
  if (alt && !e.shiftKey && ARROWS[e.key]) moveFocus(ARROWS[e.key]);
  // The digit is text; subtracting makes it a number.
  else if (ctrlShift && /^Digit[1-9]$/.test(e.code) && state.profiles[/** @type {any} */ (e.code.slice(DIGIT_CODE.length)) - 1]) {
    newTab({ profile: state.profiles[/** @type {any} */ (e.code.slice(DIGIT_CODE.length)) - 1].id });
  }
  else if (ctrlAlt && /^Digit[1-9]$/.test(e.code) && state.workspaces[/** @type {any} */ (e.code.slice(DIGIT_CODE.length)) - 1]) {
    switchWorkspace(state.workspaces[/** @type {any} */ (e.code.slice(DIGIT_CODE.length)) - 1].id);
  }
  else if (e.ctrlKey && !e.altKey && e.key === 'Tab') cycleWorkspace(e.shiftKey ? -1 : 1);
  // In a tab group, the next or previous tab; elsewhere the keys go to the shell.
  else if (ctrl && (e.key === 'PageDown' || e.key === 'PageUp') && cycleGroupTab(e.key === 'PageDown' ? 1 : -1)) { /* done */ }
  else if (ctrlShift && PLUS_KEYS.includes(e.code)) commands.zoomIn();
  else if (ctrlShift && MINUS_KEYS.includes(e.code)) commands.zoomOut();
  else if (ctrlShift && ZERO_KEYS.includes(e.code)) commands.zoomReset();
  else if (ctrl && PLUS_KEYS.includes(e.code)) commands.fontLarger();
  else if (ctrl && MINUS_KEYS.includes(e.code)) commands.fontSmaller();
  else if (ctrl && ZERO_KEYS.includes(e.code)) commands.fontReset();
  else if (ctrl && e.code === 'Comma') commands.settings();
  // Last, so Termilly’s own keys win (Settings › Actions refuses them anyway).
  else if (runActionShortcut(e)) { /* done */ }
  else return false;
  return true;
}

let swallowKeypress = false;

/** The compact view's prompt box (js/compact.js). */
const COMPACT_INPUT = '.cv-input';

/** xterm's key hook. Returns false to stop xterm from sending the key to the shell. */
setKeyHandler(e => {
  if (e.type === 'keypress' && swallowKeypress) {
    // xterm consults this hook for the keypress too; without this, Alt+Shift+= would also type '+'.
    swallowKeypress = false;
    return false;
  }
  if (e.type !== 'keydown') return true;
  swallowKeypress = runShortcut(e);
  return !swallowKeypress;
});

// Shortcuts when no terminal has focus (e.g. an empty workspace), except while typing in a field; in a detached
// window too. The compact view's prompt box stands in for its terminal, so they work there as in the terminal.
inEachDocument(doc => doc.addEventListener('keydown', e => {
  // The target may be the document itself, which has no closest(). The prompt box is inside its terminal's element.
  const target = /** @type {HTMLElement} */ (e.target);
  if (!target.closest?.(COMPACT_INPUT) && target.closest?.('.xterm, input, select, textarea')) return;
  if (runShortcut(e)) e.preventDefault();
}));

// Ctrl+wheel zooms the font, like most terminals.
byId(WORKSPACE_ID).addEventListener('wheel', e => {
  if (!e.ctrlKey || /** @type {HTMLElement} */ (e.target).closest?.('.notepad-panel')) return; // the Notepad sizes its own text
  e.preventDefault();
  e.stopPropagation(); // keep xterm from also scrolling
  if (e.deltaY < 0) commands.fontLarger(); else commands.fontSmaller();
}, { passive: false, capture: true });

// ---- Window chrome (forwarded to the host) ----

const titlebar = byId(TITLEBAR_ID);
/** The title bar's buttons: real ones, and ones only some layouts make buttons (Minimal's workspace, js/minimal.js). */
const TITLEBAR_BUTTON = 'button, [role="button"]';
// Title bar buttons must not steal keyboard focus from the terminal.
titlebar.addEventListener('mousedown', e => {
  if (targetOf(e).closest(TITLEBAR_BUTTON)) e.preventDefault();
});
titlebar.addEventListener('mousedown', e => {
  if (e.button !== 0 || targetOf(e).closest(`${TITLEBAR_BUTTON}, input`)) return;
  send(PAGE.window, { action: e.detail === 2 ? WINDOW_ACTION.maximize : WINDOW_ACTION.drag });
});
for (const button of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-window]'))) {
  button.addEventListener('click', () => {
    if (button.dataset.window === WINDOW_ACTION.close) saveNow(); // don't lose a change made in the last moments
    send(PAGE.window, { action: /** @type {string} */ (button.dataset.window) });
  });
}
for (const edge of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.edge'))) {
  edge.addEventListener('mousedown', e => {
    if (e.button === 0) send(PAGE.window, { action: WINDOW_ACTION.resize, edge: edge.dataset.edge });
  });
}
byId('search-button').addEventListener('click', () => openPalette());

onHost(HOST.windowState, m => {
  document.body.classList.toggle('maximized', m.maximized);
  document.body.classList.toggle('window-inactive', !m.active); // macOS's traffic lights go grey (app.css)
  find(document, '[data-window="maximize"]').title = m.maximized ? RESTORE_LABEL : 'Maximize';
  // Back from minimized: the page may never have lost focus, so the window's focus event below doesn't come.
  if (setWindowState(m)) seeFocused();
});

// ---- Terminal output ----

onHost(HOST.output, m => {
  const tab = state.tabs.get(m.id);
  if (!tab?.view?.term) return;
  outputArrived(tab);
  tab.view.term.write(consoleDefaults(m.data));
  noteOutput(tab);
  // The first prompt is on screen: let it paint, then show. Only until then: one timer per output piles up thousands
  // during a flood, and WebKit re-times every pending timer for each message the host sends (macOS froze for minutes).
  if (!readySent && tab === focusedTab()) setTimeout(signalReady, READY_PAINT_MS);
});

// A kept shell's missed output, drawn again as the window takes it back. The queries and bells in it were answered
// and heard back then: xterm's answers would be typed at the live prompt, and its bells and notifications raised again.
onHost(HOST.replay, m => {
  const tab = state.tabs.get(m.id);
  if (!tab?.view?.term) return;
  tab.replaying = (tab.replaying ?? 0) + 1;
  // Over as soon as it's parsed, before any live output after it; triggers (watching once parsed) go on from its end.
  tab.view.term.write(consoleDefaults(m.data), () => {
    tab.replaying = (tab.replaying ?? 1) - 1;
    outputSeen(tab);
  });
  if (!readySent && tab === focusedTab()) setTimeout(signalReady, READY_PAINT_MS);
});

// ---- Ready (the host shows a loader until then) ----

let readySent = false;

function signalReady() {
  if (readySent) return;
  readySent = true;
  send(PAGE.ready);
  send(PAGE.testReady);
  openHeld();
  const loader = document.getElementById(LOADER_ID); // Linux's (js/loader.js); Windows's is the window's own
  if (loader) {
    // js/loader.js keeps its timer on the element.
    clearTimeout(/** @type {HTMLElement & { timer?: number }} */ (loader).timer);
    loader.remove();
  }
}

// The page is laid out while the host keeps it hidden; refit once it can actually be seen.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') scheduleFit();
});

// Coming back to the window means seeing the terminal that has focus.
function seeFocused() {
  const tab = focusedTab();
  if (tab) markSeen(tab);
}
window.addEventListener('focus', seeFocused);

/**
 * A schedule's prompt asks nobody: Claude Code says it would ask (its PermissionRequest hook), then refuses the tool by
 * itself and goes on. That's no news for the user, so it still works, and its line says what it was refused.
 * @param {Tab} tab
 * @param {import('./protocol.js').Host_agent} m
 * @returns {{ m: import('./protocol.js').Host_agent, line: string | null }} line: what the sidebar says instead
 */
function refusedByItself(tab, m) {
  if (m.state !== AGENT_STATE.needsInput || !nobodyAsksIn(tab)) return { m, line: null };
  const tool = /** @type {Partial<Host_agent_1>} */ (m).tool;
  return { m: { ...m, state: AGENT_STATE.working }, line: `Refused ${tool ?? 'a tool'}: nobody to ask` };
}

// An agent reported in: Claude Code's hooks through Termilly's claude shim (source "hooks", see AgentHooks.cs), or
// `claude agents --json` for a Claude Code the hooks don't reach (source "poll", see ClaudeAgentsPoller.cs).
onHost(HOST.agent, report => {
  const tab = state.tabs.get(report.id);
  if (!tab) return;
  const { m, line: refused } = refusedByItself(tab, report);
  // Counted for waits on the agent (js/agentturns.js): its reports, the turns its prompts start, and its last answer,
  // which a wait still gives after the agent has exited.
  recordReport(tab, { ...m, event: /** @type {Partial<Host_agent_1>} */ (m).event });
  const reportedBefore = runsClaude(tab);
  tab.agent = m.state === AGENT_STATE.exited
    ? null
    : {
      // The hooks' message has the event, tool and reason; the poll's doesn't (they stay undefined then).
      state: m.state, source: m.source, event: /** @type {Partial<Host_agent_1>} */ (m).event,
      tool: /** @type {Partial<Host_agent_1>} */ (m).tool, message: m.message,
      // What the tool works on (a command, a file), for the phones: PreToolUse says; a permission request after it doesn't.
      target: /** @type {Partial<Host_agent_1>} */ (m).target ?? tab.agent?.target ?? null,
      reason: /** @type {Partial<Host_agent_1>} */ (m).reason,
      session: m.session ?? tab.agent?.session, at: Date.now(),
      // Which question it asks: the notification center's Preview answers only the one it showed (inboxpreview.js).
      askedAt: askedSince(tab.agent, m.state, Date.now()),
      // The command it asks to run, exactly: the permission dialog shows it and reads it out as steps.
      asked: askedCommand(tab.agent, /** @type {Partial<Host_agent_1> & { state: string }} */ (m)),
      // The sidebar's activity line (agentline.js): kept until an event says something new.
      line: refused ?? activityLine(m) ?? tab.agent?.line ?? null,
      // Whether this session has had a turn: only then is there a conversation to resume (hibernate.js).
      hadTurn: (tab.agent?.hadTurn && (m.session ?? tab.agent?.session) === tab.agent?.session) || /** @type {string[]} */ ([AGENT_STATE.working, AGENT_STATE.needsInput, AGENT_STATE.done, AGENT_STATE.error]).includes(m.state),
      // Where it resumes after a restart (snapshot.js): SessionStart says, the events after it don't.
      folder: /** @type {Partial<Host_agent_1>} */ (m).folder ?? tab.agent?.folder ?? null,
      // Claude Code or Codex: what resumes it and its badge. The poll only knows Claude Code.
      kind: /** @type {Partial<Host_agent_1>} */ (m).agent ?? AGENT_KIND.claude,
      // Reported from a server or WSL: its plan limits are its own account's, never this PC's (plan.js).
      remote: /** @type {Partial<Host_agent_1>} */ (m).remote ?? tab.agent?.remote ?? false,
    };
  rememberSession(tab);
  recordPrompt(tab, /** @type {Partial<Host_agent_1>} */ (m));
  // Its shell is back, and its prompt may have come before this report, while the agent's output didn't count.
  if (!tab.agent) noteOutput(tab);
  agentReported(tab, reportedBefore);
  agentChanged(tab);
});

onHost(HOST.exit, m => {
  const tab = state.tabs.get(m.id);
  if (!tab?.view?.term) return;
  if (m.ended) resumeAfterHost(tab);
  clearActivity(tab);
  if (handleSshExit(tab, m.code)) return; // an SSH connection that dropped: it reconnects (reconnect.js)
  if (m.code === 0) {
    closeTab(tab); // a clean `exit` closes the terminal
  } else {
    tab.exited = true;
    tab.view.term.write(`\r\n\x1b[90m[process exited with code ${m.code} - press any key to restart]\x1b[0m\r\n`);
  }
});

onHost(HOST.error, m => {
  const tab = state.tabs.get(m.id);
  if (!tab?.view?.term) return;
  tab.exited = true;
  tab.view.term.write(`\x1b[31mFailed to start shell: ${m.message}\x1b[0m\r\n`);
});

// ---- Start-up ----

let booted = false;

/**
 * Restores saved workspaces (or creates the first one) once settings and shell profiles are known.
 * @param {any} saved The saved workspaces, as the host read them.
 * @param {any} snapshot The terminals' saved output.
 * @param {string[]} [liveSessions] The ids of the shells the background host kept running.
 * @param {string[]} [earlyStarted] The terminals whose agent sessions the host started before the page was up.
 */
function boot(saved, snapshot, liveSessions = [], earlyStarted = []) {
  if (booted) return;
  booted = true;
  // "Start with a fresh workspace" keeps tags, sidebar and recent folders, but not the workspaces.
  const restored = restore(state.settings.session.restore === restoreSession.off && saved ? { ...saved, workspaces: [] } : saved);
  if (restored) applySnapshot(snapshot, earlyStarted);
  // Shells the background host kept running come back as they are: their own output replays, so nothing
  // saved is shown above it, and there's no last command to offer.
  for (const id of liveSessions) {
    const tab = state.tabs.get(id);
    if (tab) {
      // Nothing is typed into a shell that went on running: its agent and folder are as they were.
      keptRunning(tab);
    }
  }
  if (!restored) {
    const ws = { id: newId('w'), name: FIRST_WORKSPACE_NAME, color: WORKSPACE_COLORS[0], cwd: null, focusId: null, root: null };
    state.workspaces = [ws];
    state.activeId = ws.id;
  }
  holdOpening(); // only the terminal in focus opens before the page shows; the rest open after (openHeld)
  renderAll();
  initSidebar();
  initToolbar();
  initQuickBar();
  initNotepad();
  initTeams();
  initTodo();
  initClips();
  initInbox();
  applySettings();
  initMinimal();
  if (state.activeId) switchWorkspace(state.activeId);
  initFiles();
  // Terminals that were in windows of their own when Termilly closed open in them again; the Snippets window too.
  if (restored) reopenWindows();
  initSnippetsWindow();
  readWorkspaceRepos();
  moveWorkspaceSnippets();
  initSchedules();
  initSchedulesWindow();
  if (!restored) newTab();
  keepEarlierOfOpen();
  // Show the page when the focused terminal prints its prompt (see 'output'); straight away if there is
  // no terminal to wait for, and after a few seconds at most.
  if (!focusedTab()) signalReady();
  setTimeout(signalReady, READY_AT_MOST_MS);
  if (readySent) openHeld(); // shown before it booted (history was locked)
}

// History can't be unlocked: show the page so the unlock dialog (security.js) can be answered.
onHost(HOST.securityLocked, signalReady);

onHost(HOST.settings, m => {
  state.settings = m.settings;
  state.profiles = m.profiles ?? [];
  renderNewMenu();
  if (booted) {
    for (const tab of state.tabs.values()) updateHeader(tab);
    emit(EVENTS.workspaces);
    applySettings();
    return;
  }
  // The host sends liveSessions; protocol.js's Host_settings misnames it.
  loadBackdropInfo(); // the effects this system has, and where background pictures load from
  boot(m.workspaces, m.snapshot,
    /** @type {{ liveSessions?: string[] }} */ (/** @type {unknown} */ (m)).liveSessions ?? [], m.earlyStarted ?? []);
  offerTourOnce();
  offerWhatsNewOnce();
});

// Custom profiles were edited in Settings: the host re-detected everything and sent the new list.
onHost(HOST.profiles, m => {
  // The host sends its profiles' summaries, which the page keeps as its profiles.
  state.profiles = /** @type {SessionProfile[]} */ (/** @type {unknown} */ (m.profiles ?? []));
  renderNewMenu();
  for (const tab of state.tabs.values()) updateHeader(tab);
  emit(EVENTS.profiles);
  emit(EVENTS.workspaces);
});

send(PAGE.settingsLoad);
scriptsLoaded(); // every module has run by now: the page's own share of the start
