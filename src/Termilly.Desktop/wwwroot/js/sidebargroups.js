// @ts-check
// The groups under the workspace list, after the last workspace and "Add a computer": each under a line, with a
// heading that folds it and says how many it has. Which show is picked in the menu of the groups button in the
// Workspaces bar, which a right-click on the list's empty space opens too, and on a heading with that group's own Group by
// workspace over it, and saved with the sidebar. Rules: js/sidebargrouprules.js; rows: js/sidebargrouprows.js.

import { state, persist, emit, getSetting, EVENTS } from './store.js';
import { escapeHtml, ICONS, BADGE_SIZE } from './ui.js';
import { SEPARATOR, showMenu, showStayingMenu } from './popups.js';
import { targetOf, SIDE_GROUPS } from './dom.js';
import { MINUTE_MS } from './util.js';
import { focusTab } from './panes.js';
import { flashPickedTab } from './arrived.js';
import { openSchedules } from './scheduleswindow.js';
import { runNow } from './schedules.js';
import { GIT_TAB } from './gitwindowstate.js';
import { reopen, openPalette, PALETTE_VIEW } from './palette.js';
import { closedTerminal, closedTerminalUsed } from './closedterminals.js';
import { foldSteps, STEPS_FOLD, REOPEN, REOPEN_LABEL } from './closedsteps.js';
import { togglePreview, PREVIEW, PREVIEWED } from './closedpreview.js';
import { watchQuestions } from './questions.js';
import { rowsOf, GO, CARD_ROW } from './sidebargrouprows.js';
import { openWaitingCard } from './waitingcards.js';
import { agentFamilies, agentFamilyHtml } from './sidebargroupfamilies.js';
import { byWorkspaceHtml, PLACE_HEAD } from './sidebargroupplaces.js';
import { windowCount, openPageCount, windowRowsHtml, pageRowsHtml, windowMenuItems } from './sidebarwindows.js';
import { isOwnId } from './owngrouprules.js';
import { ownGroup, sidebarGroups as groups } from './owngroups.js';
import { ownHeadHtml, ownFreshHtml, ownRowsHtml } from './owngrouprows.js';
import { onOwnClick, ownDraft, ownHeadingItems, ownItemMenu, newGroupItem } from './owngroupclicks.js';
import { GROUP, GROUP_TITLE, withShown, withFolded, withMoved, withAllFolded, allFolded, withByWorkspace, withAllByWorkspace, allByWorkspace, groupsToDraw } from './sidebargrouprules.js';

/** @typedef {import('./sidebargrouprules.js').SidebarGroups} SidebarGroups */
/** @typedef {import('./sidebargrouprows.js').GroupRow} GroupRow */
/** @typedef {import('./sidebargroupfamilies.js').Nested} Nested */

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
/** Round a group's heading: it stays at the top while the group's rows go by (css/sidebargroups.css). */
const HEAD_TOP = 'sg-top';

/** A group's name: the user's own have the one they gave. @param {string} id */
const titleOf = id => ownGroup(id)?.name ?? GROUP_TITLE[id];

// An agent asked something or got its answer: Waiting for you lists the questions.
watchQuestions(() => emit(EVENTS.sidebar));
/** Recently closed Agents and the user's own groups say how long ago each row is from: drawn again as time passes, while they show. */
function keepAges() {
  const { shown, folded } = groups();
  if (!document.hidden && shown.some(id => (id === GROUP.closed || isOwnId(id)) && !folded.includes(id))) emit(EVENTS.sidebar);
}
setInterval(keepAges, MINUTE_MS);
document.addEventListener('visibilitychange', keepAges);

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

/** @param {GroupRow} r @param {{ name: string, what: string }} text @param {Nested} [nested] */
const rowHtml = (r, { name, what }, nested) => `<button class="tab-row sg-row${nested?.child ? ' worker-row' : ''}${r.steps ? ` closed-row${r.steps.open ? ' open' : ''}${r.steps.previewed ? ` ${PREVIEWED}` : ''}` : ''}" ${r.go}="${escapeHtml(r.id)}"${r.more ? ` ${r.more}` : ''}>${r.icon}<span class="name">${escapeHtml(name)}</span>`
  + `<span class="sg-what">${escapeHtml(what)}</span>${nested?.fold ? `<span class="chips">${nested.fold}${r.end ?? ''}</span>` : r.end ?? ''}</button>${r.steps?.html ?? ''}`;

/** A row that says its workspace. @param {GroupRow} r @param {Nested} [nested] */
const placedRowHtml = (r, nested) => rowHtml(r, { name: r.name, what: r.what ?? '' }, nested);

/** A row under its workspace's name; one in no workspace says what it did. @param {GroupRow} r @param {Nested} [nested] */
const underPlaceHtml = (r, nested) => (r.place ? rowHtml(r, { name: r.under ?? r.name, what: '' }, nested) : placedRowHtml(r, nested));

/**
 * A group's rows, under their workspaces' names or each with its own; Agents has what an agent started under it.
 * @param {string} id @param {GroupRow[]} rows @param {boolean} byWorkspace @param {string} childBadge
 */
function listedHtml(id, rows, byWorkspace, childBadge) {
  const draw = byWorkspace ? underPlaceHtml : placedRowHtml;
  const all = /** @type {<T extends { place?: GroupRow['place'] }>(items: T[], html: (item: T) => string) => string} */ (
    (items, html) => (byWorkspace ? byWorkspaceHtml(items, html) : items.map(html).join('')));
  return id === GROUP.agents ? all(agentFamilies(rows), family => agentFamilyHtml(family, rows, childBadge, draw)) : all(rows, row => draw(row));
}

/** How many a group has. @param {string} id */
const countOf = id => (id === GROUP.windows ? windowCount() : isOwnId(id) ? ownGroup(id)?.items.length ?? 0 : rowsOf(id).length);

/**
 * A group's heading: a click folds it.
 * @param {{ id: string, count: number, open: boolean }} group
 * @param {boolean} works its number says that one in it works
 */
function headHtml({ id, count, open }, works) {
  const own = ownGroup(id);
  const html = `<button class="sg-head${open ? ' open' : ''}" ${FOLD}="${id}" aria-expanded="${open}" draggable="true"><span class="ws-chev">${ICONS.rowChevron}</span><span>${escapeHtml(titleOf(id))}</span>${own ? ownFreshHtml(own, open) : ''}<i${works ? ' class="works"' : ''}>${count}</i></button>`;
  return `<div class="${HEAD_TOP}">${own ? ownHeadHtml(own, html) : html}</div>`;
}

/**
 * The groups that show, for their section under the workspaces.
 * @param {boolean} [covered] a page covers the workspace, so none of the windows listed is where the user is
 * @param {string} [childBadge] the badge's size of what an agent started, as in the workspaces over it
 */
export function groupsHtml(covered = false, childBadge = BADGE_SIZE.tiny) {
  const chosen = groups();
  // Off, the Windows group still has the way back to a page that's open.
  const pagesOnly = !chosen.shown.includes(GROUP.windows) && openPageCount() > 0;
  const now = pagesOnly ? withShown(chosen, GROUP.windows) : chosen;
  /** @type {Map<string, GroupRow[]>} */
  const rows = new Map(now.shown.filter(id => id !== GROUP.windows && !isOwnId(id)).map(id => [id, rowsOf(id)]));
  const bodyHtml = (/** @type {string} */ id, /** @type {number} */ count) => {
    const byWorkspace = now.byWorkspace.includes(id), own = ownGroup(id);
    if (own) return ownRowsHtml(own, ownDraft());
    if (id === GROUP.windows) return pagesOnly ? pageRowsHtml(covered) : windowRowsHtml(covered, byWorkspace);
    const listed = /** @type {GroupRow[]} */ (rows.get(id)).slice(0, rowsShown(id));
    return listedHtml(id, listed, byWorkspace, childBadge) + showAllHtml(id, count);
  };
  return groupsToDraw(now, id => rows.get(id)?.length ?? (pagesOnly && id === GROUP.windows ? openPageCount() : countOf(id))).map(g => `<div class="sg-group" ${GROUP_ATTRIBUTE}="${g.id}">`
    + `${headHtml(g, g.id === GROUP.agents && !!rows.get(g.id)?.some(r => r.works))}${g.open ? bodyHtml(g.id, g.count) : ''}</div>`).join('');
}

/**
 * The groups button's menu: a tick per group with how many it has, then Fold all, Group all by workspace and Hide when empty.
 * @returns {import('./popups.js').MenuEntry[]}
 */
export function groupsMenuItems() {
  const now = groups();
  return [
    { label: 'Show under the list', heading: true },
    ...now.order.map(id => ({ label: titleOf(id), hint: String(countOf(id)), checked: now.shown.includes(id), action: () => setGroups(withShown(groups(), id)) })),
    SEPARATOR,
    { label: 'Fold all', checked: allFolded(now), disabled: !now.shown.length, action: () => setGroups(withAllFolded(groups())) },
    { label: 'Group all by workspace', checked: allByWorkspace(now), disabled: !now.shown.length, action: () => setGroups(withAllByWorkspace(groups())) },
    { label: 'Hide when empty', checked: now.hideEmpty, action: () => setGroups({ ...groups(), hideEmpty: !groups().hideEmpty }) },
    SEPARATOR,
    newGroupItem(),
  ];
}

/**
 * A heading's menu: whether its group is grouped by workspace, or what the user can do with one of their own, then the groups button's.
 * @param {string} id the group's
 * @returns {import('./popups.js').MenuEntry[]}
 */
export const headingMenuItems = id => [
  { label: titleOf(id), heading: true },
  ...(isOwnId(id) ? ownHeadingItems(id) : [{ label: 'Group by workspace', checked: groups().byWorkspace.includes(id), action: () => setGroups(withByWorkspace(groups(), id)) }]),
  SEPARATOR,
  ...groupsMenuItems(),
];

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
 * Scrolls back by the rows that went under a heading at the top: folded without them, its group would be out of sight above.
 * @param {HTMLElement} target in the heading
 */
function keepHeadInPlace(target) {
  const top = target.closest(`.${HEAD_TOP}`), section = target.closest(SIDE_GROUPS), first = top?.nextElementSibling;
  if (!top || !section || !first) return;
  section.scrollTop -= Math.max(0, top.getBoundingClientRect().bottom - first.getBoundingClientRect().top);
}

/**
 * A click in a group, on its heading or one of its own rows; true when it was one. A team run's, a paired computer's
 * terminal's, a pull request's and a port's rows are the list's own: its handlers take those.
 * @param {MouseEvent} e
 */
export function onGroupClick(e) {
  if (onOwnClick(e)) return true;
  const target = targetOf(e);
  const fold = valueOf(target, FOLD), tab = valueOf(target, GO.tab), question = valueOf(target, GO.question), schedule = valueOf(target, GO.schedule), repo = valueOf(target, GO.repo);
  const card = valueOf(target, CARD_ROW), steps = valueOf(target, STEPS_FOLD), closed = valueOf(target, REOPEN), preview = valueOf(target, PREVIEW);
  if (fold) {
    keepHeadInPlace(target);
    setGroups(withFolded(groups(), fold));
  }
  // Inside the row, so before what a click on that does.
  else if (preview) togglePreview(preview, target, openClosed);
  else if (steps) foldSteps(steps);
  else if (card) openWaitingCard(card);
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
 * A closed agent's menu, on its row.
 * @param {string} id its entry's
 * @returns {import('./popups.js').MenuEntry[]}
 */
export const closedMenuItems = id => [{ label: REOPEN_LABEL, icon: ICONS.history, action: () => openClosed(id) }];

/** Whether a right-click is on the list's own empty space, over the groups or between two, not on anything in it: on it, on one of its two parts or the edge between them, or on a group itself. @param {HTMLElement} target @param {EventTarget | null} list */
const onSpace = (target, list) => target === list || target.parentElement === list || target.hasAttribute(GROUP_ATTRIBUTE);

/**
 * A right-click in a group: on its heading or a workspace's name in it the group's menu, on a Coming up row or a closed agent its own,
 * on the empty space round the groups the groups button's; true when it was one.
 * @param {MouseEvent} e
 */
export function onGroupMenu(e) {
  const target = targetOf(e), at = { x: e.clientX, y: e.clientY };
  const schedule = valueOf(target, GO.schedule), closed = valueOf(target, GO.closed), window = windowMenuItems(e), own = ownItemMenu(e);
  const heading = valueOf(target, FOLD) ?? (target.closest(`[${PLACE_HEAD}]`) && valueOf(target, GROUP_ATTRIBUTE));
  if (heading) showStayingMenu(() => headingMenuItems(heading), at);
  else if (schedule) showMenu(scheduleMenuItems(schedule), at);
  else if (closed) showMenu(closedMenuItems(closed), at);
  else if (window) showMenu(window, at);
  else if (own) showMenu(own, at);
  else if (onSpace(target, e.currentTarget)) showStayingMenu(groupsMenuItems, at);
  else return false;
  return true;
}
