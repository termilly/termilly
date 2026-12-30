// @ts-check
// How long something has run, counted on in a chat and beside it: an element with data-since says since when.

import { elapsedText } from './compactsteps.js';

const SINCE = '[data-since]';
/** How often the times are written again. */
export const COUNT_MS = 1000;

/** Writes the times in an element; true while there are any, so they're to be written again. @param {HTMLElement} root */
export function writeTimes(root) {
  const running = /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll(SINCE));
  // A selection over a time would change with it: the time waits.
  const selection = running.length ? root.ownerDocument.getSelection() : null;
  for (const el of running) {
    if (!selection || selection.isCollapsed || !selection.containsNode(el, true)) el.textContent = elapsedText(Date.now() - Number(el.dataset.since));
  }
  return running.length > 0;
}
