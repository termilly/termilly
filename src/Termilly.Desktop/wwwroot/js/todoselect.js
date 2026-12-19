// @ts-check
// Selecting tasks in To do (js/todopanel.js): a click selects a task alone, Ctrl+click adds one or takes it out,
// Ctrl+Shift+click selects every task from where the selection started to the one clicked, and a right-click on a task that's one of those selected acts on all of them.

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

/**
 * The tasks selected, by id, and where the selection started: the task last clicked or Ctrl+clicked. Cleared, it forgets
 * where it started too, so the next Ctrl+Shift+click runs from the first task shown.
 * @extends {Set<string>}
 */
export class TaskSelection extends Set {
  /** @type {string | null} */
  anchor = null;

  /**
   * A plain click: that task alone is selected, and the selection starts from it. Whether anything changed.
   * @param {string} id
   */
  only(id) {
    const same = this.size === 1 && this.has(id) && this.anchor === id;
    super.clear();
    this.add(id);
    this.anchor = id;
    return !same;
  }

  /** Ctrl+click: the task goes in, or out, and the selection starts from it. @param {string} id */
  toggle(id) {
    if (!this.delete(id)) this.add(id);
    this.anchor = id;
  }

  /**
   * Ctrl+Shift+click: every task shown from where the selection started to this one goes in, on top of those already in.
   * The start is the task last clicked or Ctrl+clicked; gone from view, the first one selected that's shown; with none, the
   * first task shown.
   * @param {readonly string[]} shown the tasks' ids, as shown
   * @param {string} id
   */
  extendTo(shown, id) {
    const from = this.anchor !== null && shown.includes(this.anchor) ? this.anchor : shown.find(task => this.has(task)) ?? null;
    const range = rangeOf(shown, from, id);
    for (const task of range) this.add(task);
    this.anchor = from ?? range[0] ?? null;
  }

  clear() {
    super.clear();
    this.anchor = null;
  }
}
