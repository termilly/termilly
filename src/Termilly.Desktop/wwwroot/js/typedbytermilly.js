// @ts-check
// The lines Termilly typed into a terminal's agent by itself (js/agenttyping.js: a worker's report, a team member's
// note). The agent's session has them as prompts like the user's; the prompt box's Up and Down leave them out.

/** How many of each terminal's are kept: the newest. */
const KEPT = 100;

/** Each terminal's lines, spacing aside, oldest first. @type {WeakMap<object, string[]>} */
const typed = new WeakMap();

/** @param {string} text */
const flat = text => text.replace(/\s+/g, ' ').trim();

/**
 * Notes a line Termilly typed into a terminal's agent.
 * @param {object} tab
 * @param {string} text
 */
export function noteTyped(tab, text) {
  const lines = [...(typed.get(tab) ?? []), flat(text)];
  typed.set(tab, lines.slice(-KEPT));
}

/**
 * Whether Termilly typed this line into the terminal's agent itself.
 * @param {object} tab
 * @param {string} text
 */
export const typedByTermilly = (tab, text) => typed.get(tab)?.includes(flat(text)) ?? false;
