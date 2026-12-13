// The progress a program reports with OSC 9;4, as a terminal keeps it.

/** A full progress bar, in percent. */
const MAX_PERCENT = 100;

/** @typedef {{ state: number, percent: number }} Progress */

/**
 * The progress a report says: none for state 0 (cleared).
 * @param {number} state 0 cleared, 1 a percentage, 2 an error, 3 working, 4 paused
 * @param {number} percent
 * @returns {Progress | null}
 */
export const progressOf = (state, percent) => (state ? { state, percent: Math.min(MAX_PERCENT, percent) } : null);

/**
 * Whether two reports say the same. Claude Code repeats its report while it works: a repeat changes nothing on screen, so
 * nothing is drawn again for it.
 * @param {Progress | null | undefined} a
 * @param {Progress | null | undefined} b
 */
export const sameProgress = (a, b) => (a?.state ?? 0) === (b?.state ?? 0) && (a?.percent ?? 0) === (b?.percent ?? 0);
