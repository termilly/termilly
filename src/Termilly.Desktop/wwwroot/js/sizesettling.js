// @ts-check
// A terminal's size settling. When its size changes, the terminal wraps what it shows again at once, its program
// hears of the new size a moment later (js/terminals.js), and an agent then wipes its screen and draws itself again.
// Until that's done the screen is half old and half new: Claude Code's rules, wrapped onto two rows, read as a panel
// of its own, and the Termilly view opened its drawer on the terminal for a moment (js/compact.js). Nothing should be
// read into the screen until it has settled.

/**
 * How long after a change of size the screen may still be half drawn: the wait before the program is told (200 ms,
 * RESIZE_SETTLE_MS in js/terminals.js) and the agent's own redraw after that.
 */
export const SETTLING_MS = 900;

/**
 * Keeps when each terminal last changed size.
 * @param {() => number} now the clock, in milliseconds
 */
export function sizeSettling(now) {
  /** @type {WeakMap<object, number>} */
  const resizedAt = new WeakMap();
  return {
    /** The terminal's size changed. @param {object} tab */
    resized(tab) {
      resizedAt.set(tab, now());
    },
    /** How long until the terminal's screen can be read again, in milliseconds; 0 once it has settled. @param {object} tab */
    msLeft(tab) {
      const at = resizedAt.get(tab);
      return at === undefined ? 0 : Math.max(0, at + SETTLING_MS - now());
    },
  };
}

/** The app's own, on the page's clock. */
export const settling = sizeSettling(() => performance.now());
