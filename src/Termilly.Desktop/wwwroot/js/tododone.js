// @ts-check
// To do's Done group (js/todopanel.js): what its Delete button takes, and its tasks' right-click menu. Done work is only
// cleared away or taken up again, so both are short and a done task isn't opened or edited.

import { ICONS } from './ui.js';
import { showToast, TOAST, UNDO } from './toasts.js';

/** Why a done task can't be edited. */
export const DONE_WHY = 'Move it to Active to change it';

/** Says a task went to Done, with Undo. @param {{ text: string }} task @param {() => void} undo */
export const sayDone = (task, undo) => void showToast({ text: `“${task.text}” moved to Done`, state: TOAST.done, action: { label: UNDO, run: undo } });

/**
 * Whether a group's Delete button takes only the tasks selected. Active's does; Done's always takes all it shows: a click
 * on any task selects it, which would leave the button with nothing to delete.
 * @param {boolean} done Done's button, or Active's
 * @param {number} selected how many tasks are selected
 */
export const clearsSelected = (done, selected) => !done && selected > 0;

/**
 * What a group's Delete button says.
 * @param {boolean} done Done's button, or Active's
 * @param {boolean} mine it takes only the tasks selected
 * @param {number} count how many it takes
 */
export function clearLabel(done, mine, count) {
  const kind = done ? 'done' : 'active';
  if (!mine) return `Clear ${kind} tasks`;
  if (!count) return `No ${kind} task is selected`;
  return `Delete the ${count === 1 ? `selected ${kind} task` : `${count} selected ${kind} tasks`}`;
}

/**
 * A done task's menu: back to Active, or deleted.
 * @template T
 * @param {T[]} tasks the ones it acts on
 * @param {{ reopen: (tasks: T[]) => void, remove: (tasks: T[]) => void }} acts
 * @param {string} [openIcon] an open task's mark
 * @returns {import('./popups.js').MenuItem[]}
 */
export function doneMenuEntries(tasks, { reopen, remove }, openIcon = '') {
  const hint = tasks.length > 1 ? String(tasks.length) : '';
  return [
    { label: 'Move to Active', icon: openIcon, hint, action: () => reopen(tasks) },
    { label: 'Delete', icon: ICONS.trash, hint, action: () => remove(tasks) },
  ];
}
