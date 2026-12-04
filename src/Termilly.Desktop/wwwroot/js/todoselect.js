// @ts-check
// Selecting tasks in To do (js/todopanel.js): Ctrl+Shift+click selects every task from where the selection started to the
// one clicked, and a right-click on a task that's one of those selected acts on all of them.

/**
 * The tasks from where the selection started to the one clicked, both in, in the order they're shown. With no start (or
 * one no longer shown), it runs from the first task shown.
 * @param {readonly string[]} shown the tasks' ids, as shown
 * @param {string | null} anchor where the selection started
 * @param {string} clicked
 * @returns {string[]}
 */
export function rangeOf(shown, anchor, clicked) {
  const to = shown.indexOf(clicked);
  if (to < 0) return [];
  const known = anchor === null ? -1 : shown.indexOf(anchor);
  const from = known < 0 ? 0 : known;
  return shown.slice(Math.min(from, to), Math.max(from, to) + 1);
}

/**
 * The tasks a right-click on one acts on: every task selected when it's one of them, or else that one alone.
 * @template {{ id: string }} T
 * @param {readonly T[]} selected the tasks selected, as shown
 * @param {T} clicked
 * @returns {T[]}
 */
export function menuTargets(selected, clicked) {
  return selected.some(task => task.id === clicked.id) ? [...selected] : [clicked];
}
