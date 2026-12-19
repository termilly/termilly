// @ts-check
// A To do task a team run took is locked while the run goes: the run writes its plan into the task and closes it when it's
// done, so nobody edits, deletes, moves or restarts it meanwhile (in the panel, from the phone, or by an agent's tools).
// Once the run has closed it (done), it's free again.

import { RUN_STATE } from './constants.js';

/** Why a locked task can't be changed. */
export const LOCKED_WHY = 'A team run is working on this task';

/**
 * A run as far as locking goes: its state, the task its plan shows in and the other tasks it took.
 * @typedef {{ id: string, name: string, state: string, todo: { task: string } | null, alsoTodo?: readonly string[] }} LockingRun
 */

/**
 * The run that isn't done yet and took this task, or null.
 * @template {LockingRun} R
 * @param {readonly R[]} runs
 * @param {string} taskId
 * @returns {R | null}
 */
export function runHolding(runs, taskId) {
  return runs.find(run => run.state !== RUN_STATE.done && (run.todo?.task === taskId || !!run.alsoTodo?.includes(taskId))) ?? null;
}

/**
 * The run that holds this task, or null. A done one is free: the run closed it, so it can be reopened or deleted while
 * the run waits to be finished.
 * @template {LockingRun} R
 * @param {readonly R[]} runs
 * @param {{ id: string, done?: boolean }} task
 * @returns {R | null}
 */
export const runHoldingTask = (runs, task) => (task.done ? null : runHolding(runs, task.id));

/**
 * Throws when a run holds the task: for the ways to change one that answer with an error (an agent's tools, the phone).
 * @param {readonly LockingRun[]} runs
 * @param {{ id: string, text: string, done?: boolean }} task
 */
export function refuseLocked(runs, task) {
  const run = runHoldingTask(runs, task);
  if (run) throw new Error(`"${task.text}" is locked: the team run "${run.name}" is working on it. It unlocks when the run is done.`);
}

/**
 * Which runs hold which tasks, as one value to compare: a run's other changes (its members working, its cost) leave it
 * the same, so what shows the locks needn't be drawn again for them.
 * @param {readonly LockingRun[]} runs
 */
export const holdsKey = runs => JSON.stringify(runs.filter(run => run.state !== RUN_STATE.done)
  .map(run => [run.id, run.name, run.todo?.task ?? null, run.alsoTodo ?? []]));
