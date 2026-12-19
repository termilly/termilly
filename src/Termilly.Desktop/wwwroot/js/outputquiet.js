// @ts-check
// When a terminal's output counts as new (the grey dot in the sidebar, panes.js noteOutput): not while its shell
// starts, not what follows a command Termilly types for it, and not a resize's repaint. A start is quiet until the
// shell's first prompt (its OSC 133 mark), with a limit counted from its first output for a shell that marks none: on a
// busy start the host can take seconds to spawn a shell, and a profile can take seconds more before the prompt.

/** How long a start stays quiet after the shell's first output when it never marks a prompt. */
export const START_LIMIT_MS = 15_000;
/** How long output is quiet after Termilly types a command (a start's cd or agent), its echo and what it prints first. */
export const TYPED_QUIET_MS = 2500;
/** How long output is quiet after a resize, and after the first prompt (the rest of its line). */
export const QUIET_MS = 1200;

/** Where a start is: waiting for the shell's first output, then for its first prompt. */
const STARTING = Object.freeze({ output: 'output', prompt: 'prompt' });

/**
 * Ignores output for a while.
 * @param {Tab} tab
 * @param {number} [ms]
 * @param {number} [now]
 */
export function quiet(tab, ms = QUIET_MS, now = Date.now()) {
  tab.quietUntil = Math.max(tab.quietUntil ?? 0, now + ms);
}

/**
 * A starting shell: nothing it prints counts until its first prompt.
 * @param {Tab} tab
 */
export function quietUntilFirstOutput(tab) {
  tab.starting = STARTING.output;
}

/**
 * The shell marked its prompt: its start is over, and output from a little after now counts.
 * @param {Tab} tab
 * @param {number} [now]
 */
export function promptShown(tab, now = Date.now()) {
  if (!tab.starting) return;
  tab.starting = undefined;
  tab.quietUntil = now + QUIET_MS;
}

/**
 * Whether output arriving now is quiet, not news. Asked on every output, so the first one starts the start's limit
 * whether or not the terminal is in view.
 * @param {Tab} tab
 * @param {number} [now]
 */
export function isQuiet(tab, now = Date.now()) {
  if (tab.starting === STARTING.output) {
    tab.starting = STARTING.prompt;
    quiet(tab, START_LIMIT_MS, now);
    return true;
  }
  return now < (tab.quietUntil ?? 0);
}
