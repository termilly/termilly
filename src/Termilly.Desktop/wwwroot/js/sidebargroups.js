// @ts-check
// The groups under the workspace list, after the last workspace and "Add a computer": each under a line, with a
// heading that folds it and says how many it has. Which show is picked in the menu of the groups button in the
// Workspaces bar, which a right-click on a heading opens too, and saved with the sidebar. Rules: js/sidebargrouprules.js;
// rows: js/sidebargrouprows.js.

import { state, persist, emit, getSetting, EVENTS } from './store.js';
import { escapeHtml, ICONS } from './ui.js';
import { SEPARATOR, showMenu, showStayingMenu } from './popups.js';
import { targetOf } from './dom.js';
import { focusTab } from './panes.js';
import { flashPickedTab } from './arrived.js';
import { openSchedules } from './scheduleswindow.js';
import { runNow } from './schedules.js';
import { GIT_TAB } from './gitwindowstate.js';
import { reopen, openPalette, PALETTE_VIEW } from './palette.js';
import { closedTerminal, closedTerminalUsed } from './closedterminals.js';
import { watchQuestions } from './questions.js';
import { rowsOf, GO } from './sidebargrouprows.js';
import { windowCount, windowRowsHtml, windowMenuItems } from './sidebarwindows.js';
import { GROUP, GROUP_TITLE, cleanedGroups, withShown, withFolded, withMoved, withAllFolded, allFolded, groupsToDraw } from './sidebargrouprules.js';

/** @typedef {import('./sidebargrouprules.js').SidebarGroups} SidebarGroups */
/** @typedef {import('./sidebargrouprows.js').GroupRow} GroupRow */

/** A group lists this many rows; its heading counts them all. Recently closed Agents lists as many as Settings says. */
const MAX_ROWS = 5;
/** The groups of the terminals in a state or of a kind list every one, as nothing else gathers the rest. @type {readonly string[]} */
const WHOLE = [GROUP.waiting, GROUP.working, GROUP.done, GROUP.agents, GROUP.shells];
/** Pull requests wait for days, so there are more of them at once. */
const PULL_ROWS = 15;
const CLOSED_ROWS_SETTING = 'interface.recentlyClosedRows';

/** How many rows a group lists. @param {string} id */
const rowsShown = id => (WHOLE.includes(id) ? Infinity : id === GROUP.closed ? Number(getSetting(CLOSED_ROWS_SETTING)) || MAX_ROWS : id === GROUP.pulls ? PULL_ROWS : MAX_ROWS);

/**
 * The row after Recently closed Agents' last when it has more than it lists: search opens on all of them.
 * @param {string} id @param {number} count
 */
const showAllHtml = (id, count) => (id === GROUP.closed && count > rowsShown(id)
  ? `<button class="tab-row sg-row sg-all" ${GO.closedAll}><span class="name">Show all ${count}</span></button>` : '');
/** A group's heading, by which a click folds it. */
const FOLD = 'data-group-fold';
/** A group, by which its heading is dragged to another place (js/sidebargroupdrag.js). */
export const GROUP_ATTRIBUTE = 'data-group';

const groups = () => cleanedGroups(state.sidebar.groups);

// An agent asked something or got its answer: Waiting for you lists the questions.
watchQuestions(() => emit(EVENTS.sidebar));

/** @param {SidebarGroups} next */
function setGroups(next) {
  state.sidebar.groups = next;
  persist();
  emit(EVENTS.sidebar);
}

/**
 * A group's heading dropped where it goes: before another group, or last.
 * @param {string} id @param {string | null} beforeId
 */
export function moveGroup(id, beforeId) {
  const now = groups(), next = withMoved(now, id, beforeId);
  if (next !== now) setGroups(next);
}

/** @param {GroupRow} r */
const rowHtml = r => `<button class="tab-row sg-row" ${r.go}="${escapeHtml(r.id)}"${r.more ? ` ${r.more}` : ''}>${r.icon}<span class="name">${escapeHtml(r.name)}</span>`
  + `<span class="sg-what">${escapeHtml(r.what ?? '')}</span>${r.end ?? ''}</button>`;

/** How many a group has. @param {string} id */
const countOf = id => (id === GROUP.windows ? windowCount() : rowsOf(id).length);

/**
 * The groups that show, for the end of the list.
 * @param {boolean} [covered] a page covers the workspace, so none of the windows listed is where the user is
 */
export function groupsHtml(covered = false) {
  /** @type {Map<string, GroupRow[]>} */
  const rows = new Map(groups().shown.filter(id => id !== GROUP.windows).map(id => [id, rowsOf(id)]));
  const bodyHtml = (/** @type {string} */ id, /** @type {number} */ count) => (id === GROUP.windows ? windowRowsHtml(covered)
    : /** @type {GroupRow[]} */ (rows.get(id)).slice(0, rowsShown(id)).map(rowHtml).join('') + showAllHtml(id, count));
  return groupsToDraw(groups(), id => rows.get(id)?.length ?? countOf(id)).map(g => `<div class="sg-group" ${GROUP_ATTRIBUTE}="${g.id}">`
    + `<button class="sg-head${g.open ? ' open' : ''}" ${FOLD}="${g.id}" aria-expanded="${g.open}" draggable="true"><span class="ws-chev">${ICONS.rowChevron}</span><span>${GROUP_TITLE[g.id]}</span><i>${g.count}</i></button>`
    + `${g.open ? bodyHtml(g.id, g.count) : ''}</div>`).join('');
}

/**
 * The groups button's menu, and a heading's: a tick per group with how many it has, then Fold all and Hide when empty.
 * @returns {import('./popups.js').MenuEntry[]}
 */
export function groupsMenuItems() {
  const now = groups();
  return [
    { label: 'Show under the list', heading: true },
    ...now.order.map(id => ({ label: GROUP_TITLE[id], hint: String(countOf(id)), checked: now.shown.includes(id), action: () => setGroups(withShown(groups(), id)) })),
    SEPARATOR,
    { label: 'Fold all', checked: allFolded(now), disabled: !now.shown.length, action: () => setGroups(withAllFolded(groups())) },
    { label: 'Hide when empty', checked: now.hideEmpty, action: () => setGroups({ ...groups(), hideEmpty: !groups().hideEmpty }) },
  ];
}

/** @param {HTMLElement} from @param {string} attribute */
const valueOf = (from, attribute) => /** @type {HTMLElement | null} */ (from.closest(`[${attribute}]`))?.getAttribute(attribute) ?? null;

/** Opens a closed terminal again, in its workspace. @param {string} id */
function openClosed(id) {
  const entry = closedTerminal(id);
  if (!entry) return;
  closedTerminalUsed(id);
  reopen(entry);
}

/**
 * A click in a group, on its heading or one of its own rows; true when it was one. A team run's, a paired computer's
 * terminal's, a pull request's and a port's rows are the list's own: its handlers take those.
 * @param {MouseEvent} e
 */
export function onGroupClick(e) {
  const target = targetOf(e);
  const fold = valueOf(target, FOLD), tab = valueOf(target, GO.tab), question = valueOf(target, GO.question), schedule = valueOf(target, GO.schedule), repo = valueOf(target, GO.repo), closed = valueOf(target, GO.closed);
  if (fold) setGroups(withFolded(groups(), fold));
  else if (tab) {
    focusTab(state.tabs.get(tab));
    flashPickedTab(state.tabs.get(tab));
  }
  else if (question) emit(EVENTS.openInbox, { question });
  else if (schedule) openSchedules({ scheduleId: schedule });
  else if (repo) emit(EVENTS.openGit, { folder: repo, show: GIT_TAB.changes });
  else if (closed) openClosed(closed);
  else if (target.closest(`[${GO.closedAll}]`)) openPalette({ filter: PALETTE_VIEW.closedAgents });
  else return false;
  return true;
}

/**
 * A Coming up row's menu.
 * @param {string} id the schedule's
 * @returns {import('./popups.js').MenuEntry[]}
 */
export const scheduleMenuItems = id => [{ label: 'Run now', icon: ICONS.play, action: () => runNow(id) }];

/**
 * A right-click in a group: on its heading the groups button's menu, on a Coming up row its own; true when it was one.
 * @param {MouseEvent} e
 */
export function onGroupMenu(e) {
  const target = targetOf(e), at = { x: e.clientX, y: e.clientY };
  const schedule = valueOf(target, GO.schedule), window = windowMenuItems(e);
  if (valueOf(target, FOLD)) showStayingMenu(groupsMenuItems, at);
  else if (schedule) showMenu(scheduleMenuItems(schedule), at);
  else if (window) showMenu(window, at);
  else return false;
  return true;
}
