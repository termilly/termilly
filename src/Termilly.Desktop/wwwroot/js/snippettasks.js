// @ts-check
// The To do tasks a snippet's {{todo}} can be: the open ones (not done), those of the focused terminal's workspace and
// its terminals first, then the rest list by list, each with where it is and how far its sub-items are. The run form
// offers them in a list; the Chat view's box at the caret (compactinput.js).

import { state } from './store.js';
import { focusedTab } from './panes.js';
import { everyTask, nameOf, LIST_KIND } from './todo.js';
import { statusOf, subProgress, TASK_STATUS } from './todolist.js';

/** @typedef {import('./todo.js').ListRef} ListRef */

/**
 * A task to pick: its id, what it says, where it is, and its sub-items done of all ("2 of 5", empty without any).
 * @typedef {{ id: string, text: string, where: string, items: string, label: string, tags: string[] }} TaskChoice
 */

/**
 * The workspace a list is in: its own, or its terminal's.
 * @param {ListRef} ref
 */
const workspaceOf = ref => (ref.kind === LIST_KIND.workspace ? ref.id : state.tabs.get(ref.id)?.wsId ?? null);

/**
 * The open tasks, the given workspace's first.
 * @param {string | null} [wsId] the workspace to put first: the focused terminal's when not given
 * @returns {TaskChoice[]}
 */
export function taskChoices(wsId = focusedTab()?.wsId ?? null) {
  const open = everyTask().filter(({ task }) => statusOf(task) !== TASK_STATUS.done);
  const here = open.filter(e => workspaceOf(e.ref) === wsId);
  return [...here, ...open.filter(e => !here.includes(e))].map(({ ref, task }) => {
    const [done, all] = subProgress(task.details);
    const where = nameOf(ref);
    const items = all ? `${done} of ${all}` : '';
    return { id: task.id, text: task.text, where, items, tags: task.tags ?? [], label: `${task.text} (${[where, items].filter(Boolean).join(', ')})` };
  });
}
