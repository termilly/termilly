// @ts-check
// Terminals wholly covered by their agent's view (js/compact.js, with its drawer closed): nothing of them shows, so
// while a size goes on changing they needn't follow it (js/terminals.js); they take their size once it settles.

/** @type {WeakSet<object>} */
const covered = new WeakSet();

/**
 * Notes whether a terminal is wholly covered by its view.
 * @param {object} tab
 * @param {boolean} is
 */
export function setCovered(tab, is) {
  if (is) covered.add(tab);
  else covered.delete(tab);
}

/** Whether a terminal is wholly covered by its view. @param {object} tab */
export const isCovered = tab => covered.has(tab);
