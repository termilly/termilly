// @ts-check
// What stands beside a chat in Focus from the rest of Termilly (js/focussideitems.js puts them with the others): the files
// the user sent, usage, agents elsewhere that wait, tasks, a Notepad page, the repository's snippets, the next schedules.
// An item with nothing in it is ''.

import { state, emit, wsById, EVENTS } from './store.js';
import { escapeHtml, ICONS } from './ui.js';
import { clockOf } from './compactlines.js';
import { pathsKnown } from './compactlinks.js';
import { picturesOf } from './pictureline.js';
import { contextFigures, windowOf, sessionKind, openUsage } from './claudeusage.js';
import { PLAN_WINDOW } from './plan.js';
import { level, FULL } from './usagerules.js';
import { rowsOf, GO } from './sidebargrouprows.js';
import { GROUP } from './sidebargrouprules.js';
import { questionById } from './questions.js';
import { runById, workspaceOfRun, teamRunHolding } from './teamstate.js';
import { openTerminalThere } from './remotepc.js';
import { focusTab } from './panes.js';
import { listOf, terminalList, workspaceList, openTodo, setStatus } from './todo.js';
import { statusOf, TASK_STATUS, STATUS_NAME } from './todolist.js';
import { LOCKED_WHY } from './todolock.js';
import { sayDone } from './tododone.js';
import { notepadPages, showPage } from './notepad.js';
import { repoOfTab, repoSnippets } from './reposnippets.js';
import { isPrompt } from './snippetkinds.js';
import { runAny, RUN_MODE } from './taskrun.js';
import { scheduleById } from './schedules.js';
import { runsInWorkspace } from './scheduleterminal.js';
import { PROMPT } from './focussides.js';
import { SIDE_ITEM } from './focussiderules.js';
import { nameHtml, limitedHtml } from './focussiderows.js';

/** @typedef {import('./focussiderows.js').SideContext} SideContext */
/** @typedef {import('./sidebargrouprows.js').GroupRow} GroupRow */

/** What a row does: opens a task or marks it done, runs a snippet, opens a page or the usage's details. */
const TASK = 'data-beside-task';
const TICK = 'data-beside-tick';
const SNIPPET = 'data-beside-snippet';
const PAGE = 'data-beside-page';
const USAGE = 'data-beside-usage';
/** What of a Notepad page stands there. */
const NOTE_LINES = 6;
const NOTE_CHARS = 400;

// ---- Files you sent ----

/** @typedef {{ icon: string, name: string, title: string }} Sent */
/** What each prompt came with, by the paths known of it then: a working agent's chat is drawn many times a second. @type {WeakMap<object, { paths: object, sent: Sent[] }>} */
const sentKnown = new WeakMap();

/** What a prompt came with: its pictures by the numbers it names them by, and the files its words lead to. @param {Tab} tab @param {import('./compactlines.js').CompactLine} line */
function sentWith(tab, line) {
  const paths = pathsKnown(tab, line.text), known = sentKnown.get(line);
  if (known?.paths === paths) return known.sent;
  const files = new Set(paths.filter(link => !link.folder).map(link => link.text.replace(/^["'@]+|["']+$/g, '')));
  const sent = [
    ...picturesOf(line.text).map(n => ({ icon: ICONS.picture, name: `Image #${n}`, title: `Image #${n}` })),
    ...[...files].map(path => ({ icon: ICONS.file, name: path.split(/[\\/]/).at(-1) ?? path, title: path })),
  ];
  sentKnown.set(line, { paths, sent });
  return sent;
}

/** @param {SideContext} c */
export const sentHtml = ({ tab, prompts, all }) => limitedHtml(SIDE_ITEM.sent, prompts.flatMap(({ line, at }) => sentWith(tab, line).map(sent => ({ sent, line, at }))),
  ({ sent: { icon, name, title }, line, at }) => `<button class="beside-row" ${PROMPT}="${at}" title="${escapeHtml(title)}">${icon}${nameHtml(name)}${line.at == null ? '' : `<small>${escapeHtml(clockOf(line.at))}</small>`}</button>`, { all, last: true });

// ---- Usage ----

const METER = Object.freeze({ context: 'Context', fiveHour: '5 hours', week: 'Week' });

/** @param {string} name @param {number | undefined} used in percent */
const meterHtml = (name, used) => (used === undefined ? '' : `<span class="beside-meter"><span>${name}</span><small>${Math.round(used)}%</small><span class="cu-meter ${level(used)}"><i style="width:${Math.min(FULL, Math.round(used))}%"></i></span></span>`);

/** @param {SideContext} c */
export function usageHtml({ tab }) {
  const kind = sessionKind(tab);
  const meters = meterHtml(METER.context, contextFigures(tab).context?.percent)
    + meterHtml(METER.fiveHour, windowOf(PLAN_WINDOW.fiveHour, kind, tab)?.used) + meterHtml(METER.week, windowOf(PLAN_WINDOW.sevenDay, kind, tab)?.used);
  return meters && `<button class="beside-usage" ${USAGE} title="Click for details">${meters}</button>`;
}

// ---- Waiting for you, Schedules ----

/** The workspace here a waiting row is about, if it's one of here. @param {GroupRow} row */
function workspaceOf({ go, id }) {
  if (go === GO.run) return workspaceOfRun(/** @type {NonNullable<ReturnType<typeof runById>>} */ (runById(id)))?.id;
  return state.tabs.get(go === GO.question ? questionById(id)?.tabId ?? '' : id)?.wsId;
}

/** A row of the sidebar's groups, as it looks here. @param {GroupRow} row */
const groupRow = row => `<button class="beside-row" ${row.go}="${escapeHtml(row.id)}"${row.more ? ` ${row.more}` : ''} title="${escapeHtml([row.name, row.what].filter(Boolean).join('\n'))}">${row.icon}${nameHtml(row.name)}${row.end ?? ''}</button>`;

/** What waits for the user outside this workspace, whose own terminals are at hand. @param {SideContext} c */
export const waitingHtml = ({ ws }) => rowsOf(GROUP.waiting).filter(row => row.go === GO.remote || workspaceOf(row) !== ws.id).map(groupRow).join('');

/** @param {SideContext} c */
export const schedulesHtml = ({ ws, all }) => limitedHtml(SIDE_ITEM.schedules, rowsOf(GROUP.coming).filter(row => {
  const schedule = scheduleById(row.id);
  return !!schedule && runsInWorkspace(schedule, ws);
}), groupRow, { all });

// ---- To do ----

/** The chat's own list and its workspace's. @param {{ tab: Tab, ws: Workspace }} c */
const openTasks = ({ tab, ws }) => [terminalList(tab), workspaceList(ws)].flatMap(ref => (listOf(ref)?.tasks ?? []).filter(task => !task.done).map(task => ({ ref, task })));

/** @param {SideContext} c */
export const todoHtml = c => limitedHtml(SIDE_ITEM.todo, openTasks(c), ({ task }) => {
  const id = escapeHtml(task.id), status = statusOf(task), locked = !!teamRunHolding(task);
  // One an agent works on or that waits in Review is closed where its work is.
  const off = locked || status !== TASK_STATUS.open;
  return `<div class="beside-task"><button class="beside-tick" ${TICK}="${id}" title="${locked ? LOCKED_WHY : off ? STATUS_NAME[status] : 'Mark as done'}" aria-label="Mark as done"${off ? ' disabled' : ''}><i></i></button>`
    + `<button class="beside-row" ${TASK}="${id}" title="${escapeHtml(task.text)}">${nameHtml(task.text)}${off ? `<small>${STATUS_NAME[status]}</small>` : ''}</button></div>`;
}, c);

/** @param {{ tab: Tab, ws: Workspace }} c @param {string} id @param {boolean} done marks it done, or opens it in To do */
function onTask(c, id, done) {
  const found = openTasks(c).find(({ task }) => task.id === id);
  if (!found) return;
  const { ref, task } = found;
  if (!done) return openTodo(ref, id);
  if (teamRunHolding(task)) return;
  setStatus(ref, id, TASK_STATUS.done);
  sayDone(task, () => {
    if (listOf(ref) && !teamRunHolding(task)) setStatus(ref, id, TASK_STATUS.open);
  });
}

// ---- Notepad ----

/** The page that stands there: the one picked while there is one, else the one the Notepad is at. @param {string | undefined} picked */
export const pageShown = picked => notepadPages().find(page => page.id === picked) ?? notepadPages().find(page => page.id === state.notepad.activeId) ?? null;

/** @param {SideContext} c */
export function notepadHtml({ page: picked }) {
  const page = pageShown(picked);
  // Its start is enough: a page can be long.
  const text = page?.text.trimStart().slice(0, NOTE_CHARS).split('\n').filter(line => line.trim()).slice(0, NOTE_LINES).join('\n').trimEnd();
  // One picked stays with nothing on it: its menu is where another is picked.
  return page && (text || page.id === picked) ? `<button class="beside-note" ${PAGE}="${escapeHtml(page.id)}" title="${escapeHtml(page.name)}">${escapeHtml(text || 'Empty page')}</button>` : '';
}

// ---- Snippets ----

/** A paired computer's repository isn't one of here. @param {Tab} tab */
const snippetsOf = tab => (tab.virtual ? [] : repoSnippets(repoOfTab(tab)));

/** @param {SideContext} c */
export const snippetsHtml = ({ tab, all }) => limitedHtml(SIDE_ITEM.snippets, snippetsOf(tab), s =>
  `<button class="beside-row" ${SNIPPET}="${escapeHtml(s.id)}" title="${escapeHtml(s.command)}\n${isPrompt(s) ? 'Goes to the agent' : 'Runs in a new terminal'}">${isPrompt(s) ? ICONS.send : ICONS.play}${nameHtml(s.name)}</button>`, { all });

// ---- Clicks ----

/** What a click on a row does, by its attribute. @type {Record<string, (c: { tab: Tab, ws: Workspace }, id: string, row: HTMLElement) => void>} */
const ACTS = {
  [TASK]: (c, id) => onTask(c, id, false),
  [TICK]: (c, id) => onTask(c, id, true),
  [PAGE]: (_, id) => showPage(id),
  [USAGE]: ({ tab }, _, row) => openUsage(tab, row),
  [SNIPPET]: ({ tab }, id) => {
    const snippet = snippetsOf(tab).find(s => s.id === id);
    // A command in the agent's own terminal would be a prompt to it.
    if (snippet) void runAny(snippet, RUN_MODE.newTerminal);
  },
  [GO.tab]: (_, id) => focusTab(state.tabs.get(id)),
  [GO.question]: (_, id) => emit(EVENTS.openInbox, { question: id }),
  [GO.run]: (_, id) => emit(EVENTS.openRun, id),
  [GO.remote]: (_, id, row) => openTerminalThere(id, row.dataset.pane ?? ''),
  [GO.schedule]: (_, id) => emit(EVENTS.openSchedules, { scheduleId: id }),
};

/** A click on one of these items' rows; true when it was one. @param {Tab} tab @param {HTMLElement} row */
export function clickMore(tab, row) {
  const ws = wsById(tab.wsId), attribute = Object.keys(ACTS).find(name => row.hasAttribute(name));
  if (!ws || !attribute) return false;
  ACTS[attribute]({ tab, ws }, row.getAttribute(attribute) ?? '', row);
  return true;
}
