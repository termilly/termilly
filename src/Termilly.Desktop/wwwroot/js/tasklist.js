// @ts-check
// A terminal's subagents and background tasks as the task viewer lists them (js/taskviewer.js): the running ones, then
// the finished ones, which stay until cleared. The host lets an ended task go after a minute and the sidebar a finished
// subagent after a few seconds, so each finished one is kept here (tab.taskHistory) once seen.

import { TASK_STATE } from './constants.js';
import { ROW_STATE } from './subagents.js';
import { titleOf } from './taskrows.js';
import { taskKey, subagentKey } from './taskkeys.js';
import { on, EVENTS } from './store.js';

/** How many finished ones a terminal keeps: the latest. */
export const MAX_FINISHED = 100;

/** What's listed: a background task, or a subagent. */
export const TASK_KIND = Object.freeze({ task: 'task', subagent: 'subagent' });
/** What the list says each kind is. */
export const KIND_LABEL = Object.freeze({ [TASK_KIND.task]: 'Task', [TASK_KIND.subagent]: 'Subagent' });

/**
 * One subagent or background task in the list: its key, kind, name, state (TASK_STATE's, or ROW_STATE.unknown for a
 * subagent not known to have finished), when it started and ended, and what it is (task or row).
 * @typedef {{ key: string, kind: 'task' | 'subagent', name: string, state: string, startedAt: number,
 *   endedAt?: number, task?: TaskView, row?: import('./subagents.js').SubagentRow }} TaskItem
 */

/**
 * The list's two parts.
 * @typedef {{ running: TaskItem[], finished: TaskItem[] }} TaskLists
 */

/** @param {TaskView} task @returns {TaskItem} */
const fromTask = task => ({
  key: taskKey(task.id), kind: TASK_KIND.task, name: titleOf(task), state: task.state, startedAt: task.startedAt,
  endedAt: task.endedAt ?? undefined, task,
});

/** A subagent's state as a task's: running, done, or (finished without saying how) unknown. @type {Record<string, string>} */
const SUBAGENT_STATE = { [ROW_STATE.running]: TASK_STATE.running, [ROW_STATE.done]: TASK_STATE.done, [ROW_STATE.unknown]: ROW_STATE.unknown };

/** @param {import('./subagents.js').SubagentRow} row @returns {TaskItem} */
const fromSubagent = row => ({
  key: subagentKey(row.id), kind: TASK_KIND.subagent,
  name: [row.type, row.description].filter(Boolean).join(': ') || KIND_LABEL.subagent,
  state: SUBAGENT_STATE[row.state] ?? ROW_STATE.unknown, startedAt: row.startedAt, endedAt: row.endedAt, row,
});

/** @param {Tab} tab */
const historyOf = tab => (tab.taskHistory ??= new Map());

/**
 * The terminal's subagents and tasks now: running ones oldest first, then finished ones newest first, the cleared
 * left out. Finished ones seen now are kept from here on.
 * @param {Tab} tab
 * @returns {TaskLists}
 */
export function taskLists(tab) {
  const live = [...(tab.shellTasks ?? []).map(fromTask), ...[...(tab.subagents?.rows.values() ?? [])].map(fromSubagent)];
  const history = historyOf(tab);
  const cleared = tab.taskCleared ?? new Set();
  for (const item of live) if (item.state !== TASK_STATE.running && !cleared.has(item.key)) history.set(item.key, item);
  trim(history);
  const running = live.filter(item => item.state === TASK_STATE.running).sort((a, b) => a.startedAt - b.startedAt);
  const finished = [...history.values()].sort((a, b) => (b.endedAt ?? b.startedAt) - (a.endedAt ?? a.startedAt));
  // A cleared one the host or the sidebar still lists isn't brought back; once they let it go, it's forgotten.
  const liveKeys = new Set(live.map(item => item.key));
  for (const key of cleared) if (!liveKeys.has(key)) cleared.delete(key);
  return { running, finished };
}

/** @param {Map<string, TaskItem>} history */
function trim(history) {
  if (history.size <= MAX_FINISHED) return;
  const oldest = [...history.values()].sort((a, b) => (a.endedAt ?? a.startedAt) - (b.endedAt ?? b.startedAt));
  for (const item of oldest.slice(0, history.size - MAX_FINISHED)) history.delete(item.key);
}

/**
 * One of the terminal's subagents or tasks, running or finished, or null when it isn't listed.
 * @param {Tab} tab
 * @param {string} key
 */
export function taskItem(tab, key) {
  const { running, finished } = taskLists(tab);
  return running.find(item => item.key === key) ?? finished.find(item => item.key === key) ?? null;
}

/**
 * Clears finished ones from the list: one, or all of them.
 * @param {Tab} tab
 * @param {string} [key] none: every finished one
 */
export function clearFinished(tab, key) {
  const history = historyOf(tab);
  const keys = key ? [key] : [...history.keys()];
  const cleared = (tab.taskCleared ??= new Set());
  for (const k of keys) {
    if (!history.delete(k)) continue;
    cleared.add(k);
  }
}

/**
 * Brings a cleared one back, as its row in the sidebar is clicked.
 * @param {Tab} tab
 * @param {string} key
 */
export function unclear(tab, key) {
  tab.taskCleared?.delete(key);
}

/**
 * The terminal's list is gone with it.
 * @param {Tab} tab
 */
export function forgetTasks(tab) {
  tab.taskHistory?.clear();
  tab.taskCleared?.clear();
}

// Each finished one is kept as it finishes, before the host or the sidebar lets it go, whether or not the list is open.
on(EVENTS.tab, tab => {
  if (tab?.shellTasks?.length || tab?.subagents?.rows.size) taskLists(tab);
});
