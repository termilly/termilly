// @ts-check
// What keeps the title bar on screen while it hides itself (js/titlebarhover.js): each part that needs it says when it
// starts and when it ends. Nothing here knows whether the title bar hides, so the parts needn't either.

/** What can keep it on screen: the search in it, a broadcast (its Stop), a group of its buttons dragged, the tour. */
export const TITLEBAR_HOLD = Object.freeze({ search: 'search', broadcast: 'broadcast', drag: 'drag', tour: 'tour' });

/** @type {Set<string>} */
const holds = new Set();
/** @type {(by: string, on: boolean) => void} */
let listener = () => {};

/**
 * Keeps the title bar on screen, or no longer.
 * @param {string} by one of TITLEBAR_HOLD
 * @param {boolean} on
 */
export function holdTitleBar(by, on) {
  if (holds.has(by) === on) return;
  if (on) holds.add(by);
  else holds.delete(by);
  listener(by, on);
}

/** Whether anything keeps it on screen, or this. @param {string} [by] one of TITLEBAR_HOLD */
export const titleBarHeld = by => (by ? holds.has(by) : holds.size > 0);

/** Calls `fn` when a hold starts or ends. @param {(by: string, on: boolean) => void} fn */
export function onTitleBarHold(fn) {
  listener = fn;
}
