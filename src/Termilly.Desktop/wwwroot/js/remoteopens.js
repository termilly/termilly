// @ts-check
// Terminals opened on other computers from here (the empty workspace page's chips, js/remotepc.js openThere), waiting
// to be shown here. Each wait is the one terminal its computer said it opened, so launches close together each show
// their own, and a terminal opened there by someone else at the same time shows none of them.

/**
 * A terminal asked for on a computer.
 * @typedef {{ pc: string, pane: string }} OpenWait
 */

/**
 * The waits, by computer and terminal.
 * @returns {{ add: (pc: string, pane: string) => void, take: (listed: (pc: string) => string[]) => OpenWait[] }}
 */
export function openWaits() {
  /** @type {OpenWait[]} */
  let waiting = [];
  return {
    /** Waits for the terminal a computer said it opened. */
    add(pc, pane) {
      if (!waiting.some(w => w.pc === pc && w.pane === pane)) waiting.push({ pc, pane });
    },
    /**
     * The waits whose terminal its computer lists now, in the order they were asked for: they're done.
     * @param {(pc: string) => string[]} listed the terminals a computer lists now
     */
    take(listed) {
      const ready = waiting.filter(w => listed(w.pc).includes(w.pane));
      waiting = waiting.filter(w => !ready.includes(w));
      return ready;
    },
  };
}
