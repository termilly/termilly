// @ts-check
// The To do tasks an agent's worktree is for: those a prompt put in with {{todo}} names. Merging its work finishes them,
// and undoing the merge opens them again.

import { state, persist } from './store.js';
import { HOOK_EVENT } from './constants.js';
import { tasksNamed } from './snippetknown.js';
import { findTask, setStatus } from './todo.js';
import { TASK_STATUS } from './todolist.js';
import { runHoldingTask } from './todolock.js';
import { teams } from './teamstate.js';
import { showToast, UNDO } from './toasts.js';

/** @typedef {NonNullable<Tab['worktree']>} Worktree */

/**
 * Keeps the tasks a prompt names with the worktree its agent works in.
 * @param {Tab} tab
 * @param {string} prompt
 */
export function linkTasks(tab, prompt) {
  const wt = tab.worktree;
  if (!wt) return;
  const added = tasksNamed(prompt).filter(id => findTask(id) && !wt.tasks?.includes(id));
  if (!added.length) return;
  wt.tasks = [...(wt.tasks ?? []), ...added];
  persist();
}

/**
 * An agent's report (main.js): a prompt typed straight into its terminal names its tasks too.
 * @param {Tab} tab
 * @param {{ event?: string, prompt?: string | null }} m
 */
export function linkPromptTasks(tab, m) {
  if (m.event === HOOK_EVENT.userPromptSubmit && m.prompt) linkTasks(tab, m.prompt);
}

/**
 * Whether someone else still works on a task: a run out of sight, a team run, or a terminal outside this worktree.
 * That closes it, not this merge.
 * @param {TodoTask} task
 * @param {Worktree} wt
 */
function heldElsewhere(task, wt) {
  const tab = task.terminal ? state.tabs.get(task.terminal) : null;
  return !!task.run || !!runHoldingTask(teams.runs, task) || (!!tab && tab.worktree?.path !== wt.path);
}

/**
 * The worktree's work is merged: its tasks are done, with a note whose Undo opens them again. The worktree is no longer
 * for them, so a later merge doesn't finish one the user opened again.
 * @param {Worktree} wt
 * @param {Document} doc
 * @returns {string[]} the tasks this finished
 */
export function finishTasks(wt, doc) {
  const finished = (wt.tasks ?? []).flatMap(id => {
    const found = findTask(id);
    return found && !found.task.done && !heldElsewhere(found.task, wt) ? [found] : [];
  });
  for (const { ref, task } of finished) setStatus(ref, task.id, TASK_STATUS.done);
  const ids = finished.map(({ task }) => task.id);
  if (wt.tasks) wt.tasks = wt.tasks.filter(id => !ids.includes(id));
  if (ids.length) {
    const what = ids.length === 1 ? `“${finished[0].task.text}” is done` : `${ids.length} tasks are done`;
    showToast({ text: what, action: { label: UNDO, run: () => reopenTasks(ids) } }, doc);
  }
  return ids;
}

/**
 * Opens tasks a merge finished again; one opened or deleted meanwhile is left as it is.
 * @param {readonly string[]} ids
 */
export function reopenTasks(ids) {
  for (const id of ids) {
    const found = findTask(id);
    if (found?.task.done) setStatus(found.ref, id, TASK_STATUS.open);
  }
}
