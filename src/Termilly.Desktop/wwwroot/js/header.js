// @ts-check
// A pane's header: shell badge, tab name (a click opens its menu, a double click renames), what's going on in the terminal (an
// environment, notes, results, broadcast), Stop while an agent works, what's pinned from its menu (js/titlepins.js), and Close. Its agent's session,
// the files it changed and the git branch are in its status bar (statusbar.js). The tag picker, the menu and renaming
// are modules of their own.

import { state, on, activityOf, EVENTS, wsById } from './store.js';
import { tabBadgeHtml, escapeHtml, ICONS, activityHtml } from './ui.js';
import { setHeaderBuilder } from './panes.js';
import { isCandidate, isReceiving, toggleReceiver } from './broadcast.js';
import { notesFor, noteTitle, firstLine, editHostNote, NOTE_KIND } from './notes.js';
import { openTodo, terminalList, workspaceList } from './todo.js';
import { environmentOf, ENV_CLASS, ENV_COLOR } from './environments.js';
import { isAgentWorking, stopAgent, stopTitle } from './agentline.js';
import { accessMarkText } from './together.js';
import { closeByHand } from './closeterminal.js';
import { beginRename, shownName, PANE_NAME } from './rename.js';
import { openTabMenu, tabMenuEntries } from './tabmenu.js';
import { viewEntries } from './compact.js';
import { closeAll } from './popups.js';
import { PIN_PLACE, PINS, PINS_HTML, menuButtonHtml, drawPins, drawButtons, wirePins, wireTitleMenu } from './titlepins.js';
import { find, setHtmlIfChanged, targetOf, fullNameWhenCut } from './dom.js';
import { titleBranch } from './worktreeplace.js';
import { markBarParts } from './panebar.js';
import { showTaskChip } from './backgroundtasks.js';
import { openTaskViewer } from './taskviewer.js';
import { markGrip } from './panegrip.js';
import { ALLOW_MARK_HTML, showAllowMark, wireAllowMark } from './allowmark.js';

/** The header's parts that change with the terminal (HEADER_HTML has them). */
const PINNED_NOTE = '.pane-note';
const TASKS_CHIP = '.tasks-chip';
const BROADCAST_TOGGLE = '.bc-toggle';
const STOP_BUTTON = '.agent-stop-btn';
/** The icon and name (and what's beside them): a click there opens the terminal's menu. */
const TITLE = '.pane-title';

/** A team member's title bar. */
const MEMBER_CLASS = 'team-member';
/** The pane's class while it receives a broadcast (its stripe). */
const RECEIVING_CLASS = 'broadcast';

const HEADER_HTML = `
    <span class="pane-title"><span class="env-chip" hidden></span><span class="badge-slot"></span><span class="pane-name"></span>${menuButtonHtml('Terminal menu')}<span class="activity-slot"></span><span class="pane-status" hidden></span></span>
    <span class="pane-worktree" hidden></span>
    <button class="pane-note" hidden></button>
    <span class="access-mark" hidden></span>
    ${ALLOW_MARK_HTML}
    <button class="bc-toggle" hidden></button>
    <button class="tasks-chip" title="Background agents and tasks: show them live" hidden></button>
    <span class="pane-actions">
      <button class="pane-btn agent-stop-btn" title="Stop the agent (Esc)" aria-label="Stop" hidden>${ICONS.stopSquare}</button>
      ${PINS_HTML}
      <button class="pane-btn close-btn" title="Close terminal (Ctrl+Shift+W)">${ICONS.terminalClose}</button>
    </span>`;

setHeaderBuilder(tab => buildHeader(tab));

/** @param {Tab} tab */
export function buildHeader(tab) {
  const header = document.createElement('div');
  // A team member's terminal belongs to its run: notes, Set aside, Close or menu on its title bar (css/teams.css).
  header.className = tab.team ? `pane-header ${MEMBER_CLASS}` : 'pane-header';
  header.innerHTML = HEADER_HTML;
  wireHeader(tab, header);
  // Assigned before updateHeader so it can find the elements through the tab.
  /** @type {TabView} */ (tab.view).header = header;
  updateHeader(tab);
  return header;
}

/**
 * @param {Tab} tab
 * @param {HTMLElement} header
 */
function wireHeader(tab, header) {
  /**
   * @param {string} selector
   * @param {(e: MouseEvent) => unknown} fn
   */
  const click = (selector, fn) => find(header, selector).addEventListener('click', fn);
  fullNameWhenCut(find(header, PANE_NAME));
  // On the header, not the name: dragging it captures the pointer (panes.js), so the clicks land on the header.
  header.addEventListener('dblclick', e => {
    const name = header.ownerDocument.elementFromPoint(e.clientX, e.clientY)?.closest(PANE_NAME);
    if (!name || !header.contains(name) || tab.team) return;
    closeAll(); // the menu its first click opened
    beginRename(tab);
  });
  // The same menu as a right-click on the header.
  if (!tab.team) wireTitleMenu(header, TITLE, title => openTabMenu(tab, title));
  wirePins(find(header, PINS), tab.team ? null : PIN_PLACE.terminal, () => (tab.team ? viewEntries(tab) : tabMenuEntries(tab)));
  click('.close-btn', () => closeByHand(tab));
  click(BROADCAST_TOGGLE, () => toggleReceiver(tab));
  click(TASKS_CHIP, () => openTaskViewer(tab));
  click(STOP_BUTTON, () => stopAgent(tab));
  wireAllowMark(tab, header);
  click(PINNED_NOTE, e => openPinned(tab, /** @type {string} */ (/** @type {HTMLElement} */ (e.currentTarget).dataset.kind)));
  header.addEventListener('contextmenu', e => {
    // Its name being edited gets the text menu (js/browsermenu.js), not the tab's.
    if (targetOf(e).closest('input')) return;
    e.preventDefault();
    if (!tab.team) openTabMenu(tab, { x: e.clientX, y: e.clientY });
  });
}

/** @param {Tab} tab */
export function updateHeader(tab) {
  const header = tab.view?.header;
  if (!header) return;
  find(header, '.badge-slot').innerHTML = tabBadgeHtml(tab);
  showEnvironment(tab, header);
  const name = /** @type {HTMLElement | null} */ (header.querySelector(PANE_NAME));
  if (name) name.textContent = shownName(tab);
  find(header, STOP_BUTTON).hidden = !isAgentWorking(tab);
  find(header, STOP_BUTTON).title = stopTitle(tab);
  showPins(tab);
  showChips(tab, header);
  showNotes(tab, header);
  showStatus(tab, header);
  showWorktree(tab, header);
  header.classList.toggle('no-history', !!tab.noHistory);
  showBroadcast(tab, header);
  showActivity(tab, header);
  markBarParts(header);
  markGrip(header);
}

/**
 * Production (or staging): a coloured frame, a tinted header and a chip (environments.js).
 * @param {Tab} tab
 * @param {HTMLElement} header
 */
function showEnvironment(tab, header) {
  const env = environmentOf(tab);
  const chip = find(header, '.env-chip');
  chip.hidden = !env;
  if (env) {
    chip.textContent = env.label;
    chip.title = `This terminal is on ${env.id === 'prod' ? 'production' : env.label.toLowerCase()}`;
  }
  const pane = /** @type {TabView} */ (tab.view).el;
  if (!pane) return;
  pane.classList.toggle(ENV_CLASS, !!env);
  pane.classList.toggle('env-tint', !!env && !!state.settings.safety.prodTint);
  if (env) pane.style.setProperty(ENV_COLOR, env.color); else pane.style.removeProperty(ENV_COLOR);
}

/**
 * What commands here produced, another agent's access, and its background tasks.
 * @param {Tab} tab
 * @param {HTMLElement} header
 */
function showChips(tab, header) {
  // Another terminal's agent reading or typing here just now (together.js).
  const access = find(header, '.access-mark');
  access.hidden = !tab.access?.mark;
  access.textContent = accessMarkText(tab);
  showAllowMark(tab, header);
  // The agent's background tasks while they run (backgroundtasks.js).
  showTaskChip(tab, find(header, TASKS_CHIP));
}

/**
 * Opens the list a pinned note is on.
 * @param {Tab} tab
 * @param {string} kind
 */
function openPinned(tab, kind) {
  if (kind === NOTE_KIND.host) editHostNote(tab.profile);
  else openTodo(kind === NOTE_KIND.workspace ? workspaceList(/** @type {Workspace} */ (wsById(tab.wsId))) : terminalList(tab));
}

/**
 * @param {Tab} tab
 * @param {HTMLElement} header
 */
function showNotes(tab, header) {
  // A pinned note (the terminal's, its host's or its workspace's): its first line, all of them on hover.
  const notes = notesFor(tab);
  const pinned = notes.find(n => n.pinned);
  const noteEl = find(header, PINNED_NOTE);
  noteEl.hidden = !pinned;
  if (pinned) {
    noteEl.innerHTML = `${ICONS.note}<span>${escapeHtml(firstLine(pinned.text))}</span>`;
    noteEl.dataset.kind = pinned.kind;
    noteEl.title = `${noteTitle(notes)}\nClick to open`;
  }
}

/**
 * A status a script or agent set (termilly status, the MCP server's set_status).
 * @param {Tab} tab
 * @param {HTMLElement} header
 */
function showStatus(tab, header) {
  find(header, TITLE).title = tab.openedBy ? `Opened from ${tab.openedBy}` : '';
  const status = find(header, '.pane-status');
  status.hidden = !tab.status;
  status.textContent = tab.status ?? '';
  status.title = tab.status ? 'Set by a script or agent through Termilly’s API' : '';
}

/**
 * The branch of the worktree a terminal works in, with the worktree's mark (research/mockups/worktrees, See A).
 * @param {Tab} tab
 * @param {HTMLElement} header
 */
function showWorktree(tab, header) {
  const mark = find(header, '.pane-worktree');
  const branch = titleBranch(tab);
  mark.hidden = !branch;
  mark.title = branch?.title ?? '';
  setHtmlIfChanged(mark, branch ? `${ICONS.git}<span>${escapeHtml(branch.text)}</span>` : '');
}

/**
 * Broadcast: terminals in scope get an in/out switch, and the ones receiving get a stripe.
 * @param {Tab} tab
 * @param {HTMLElement} header
 */
function showBroadcast(tab, header) {
  const bc = find(header, BROADCAST_TOGGLE);
  const receiving = isReceiving(tab);
  bc.hidden = !isCandidate(tab);
  bc.classList.toggle('on', receiving);
  bc.textContent = receiving ? 'Receiving' : 'Not receiving';
  bc.title = receiving ? 'Typing in the broadcast reaches this terminal. Click to leave it out.' : 'Click to include this terminal in the broadcast.';
  /** @type {TabView} */ (tab.view).el?.classList.toggle(RECEIVING_CLASS, receiving);
}

/**
 * The spinner next to the name; the pane's border follows it too (red for an error, amber when paused).
 * @param {Tab} tab
 * @param {HTMLElement} header
 */
function showActivity(tab, header) {
  const activity = activityOf(tab);
  if (/** @type {TabView} */ (tab.view).el) {
    /** @type {TabView} */ (tab.view).el.dataset.activity = activity?.kind ?? '';
  }
  const slot = /** @type {HTMLElement | null} */ (header.querySelector('.activity-slot'));
  if (slot) setHtmlIfChanged(slot, activityHtml(activity));
}

/**
 * The buttons pinned from its menu (js/titlepins.js); a team member's bar has its view instead.
 * @param {Tab} tab
 */
function showPins(tab) {
  const header = tab.view?.header;
  if (!header) return;
  const pins = find(header, PINS);
  if (tab.team) drawButtons(pins, viewEntries(tab));
  else drawPins(PIN_PLACE.terminal, pins, () => tabMenuEntries(tab));
}

on(EVENTS.tab, updateHeader);
on(EVENTS.titlePins, (/** @type {Tab | undefined} */ tab) => { for (const t of tab ? [tab] : state.tabs.values()) showPins(t); });
// Git said where a terminal is, or its shell moved: the worktree's branch in the title follows.
for (const event of [EVENTS.workspaces, EVENTS.cwd]) {
  on(event, () => { for (const tab of state.tabs.values()) if (tab.view?.header) showWorktree(tab, tab.view.header); });
}
on(EVENTS.tags, () => { for (const tab of state.tabs.values()) updateHeader(tab); });
on(EVENTS.settings, () => { for (const tab of state.tabs.values()) updateHeader(tab); });
