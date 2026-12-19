// @ts-check
// When a terminal's output counts as new (the grey dot in the sidebar, panes.js noteOutput): not while its shell starts,
// nor while it repaints after a resize. A starting shell's quiet runs from its first output, not from when it was asked
// for: on a busy start the host can take seconds to spawn it, and its first prompt then came after the quiet ran out.

/** How long output is ignored from a shell's first output (its start-up), and after a resize. */
export const STARTING_QUIET_MS = 2500;
export const QUIET_MS = 1200;

/**
 * Ignores output for a while (a resize repaint).
 * @param {Tab} tab
 * @param {number} [ms]
 * @param {number} [now]
 */
export function quiet(tab, ms = QUIET_MS, now = Date.now()) {
  tab.quietUntil = Math.max(tab.quietUntil ?? 0, now + ms);
}

/**
 * A starting shell: nothing it prints counts until a while after its first output.
 * @param {Tab} tab
 */
export function quietUntilFirstOutput(tab) {
  tab.startingQuiet = true;
}

/**
 * Whether output arriving now is quiet, not news. Asked on every output, so the first one starts the start-up's
 * countdown whether or not the terminal is in view.
 * @param {Tab} tab
 * @param {number} [now]
 */
export function isQuiet(tab, now = Date.now()) {
  if (tab.startingQuiet) {
    tab.startingQuiet = false;
    quiet(tab, STARTING_QUIET_MS, now);
    return true;
  }
  return now < (tab.quietUntil ?? 0);
}
