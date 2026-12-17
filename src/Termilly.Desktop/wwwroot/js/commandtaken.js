// @ts-check
// What the Chat does after it typed one of Termilly's own commands into an agent (js/compact.js typeWithDrawerShut),
// each time the agent's screen changes: the terminal stays out of sight until the agent has taken the command, and a
// question it asks about the command itself (Claude Code's "Switch model?") gets its yes, once. Pure, so the tests can
// load it on its own.

/** What to do at a change of the screen. */
export const TAKEN = Object.freeze({
  /** Not taken yet, or its question was answered and still shows. */
  wait: 'wait',
  /** Its question shows: press its yes. */
  press: 'press',
  /** Taken, and a question about it may still come: over soon, unless one does. */
  settle: 'settle',
  /** Over: the terminal may show again. */
  done: 'done',
});

/**
 * @param {object} now
 * @param {boolean} now.asks whether the command may be asked about
 * @param {string | null} now.key the key that says yes to the question on the screen; null when none shows
 * @param {boolean} now.pressed whether that yes was pressed already
 * @param {boolean} now.taken whether the agent took the command: its input line is empty again, or a list of its own shows
 * @param {boolean} now.clear whether its input line is empty, with no list of its own
 * @returns {string} a TAKEN
 */
export function takenStep({ asks, key, pressed, taken, clear }) {
  if (key) return pressed ? TAKEN.wait : TAKEN.press;
  // Answered: over once its question is gone. A list half drawn again meanwhile isn't that yet.
  if (pressed) return clear ? TAKEN.done : TAKEN.wait;
  if (!taken) return TAKEN.wait;
  // The agent may clear its input line in one go and draw its question in the next, or draw the question in parts.
  return asks ? TAKEN.settle : TAKEN.done;
}
