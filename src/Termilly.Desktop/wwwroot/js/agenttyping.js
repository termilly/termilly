// @ts-check
// A line Termilly types into a terminal's agent by itself: a team member's note (js/teamterminals.js), a worker's
// report to the agent that started it (js/workers.js). It waits out an open permission prompt, as what's typed into
// one answers it, and goes only to an agent, never to the shell one left behind.

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { state, on, runningAgent, EVENTS } from './store.js';
import { beforeEnter } from './enterwait.js';
import { AGENT_STATE } from './constants.js';
import { noteTyped } from './typedbytermilly.js';

const PASTE = Object.freeze({ start: '\x1b[200~', end: '\x1b[201~' });

/** Lines waiting for an agent's open permission prompt to be answered. @type {Set<() => void>} */
const held = new Set();

/**
 * Once a terminal's agent has no open permission prompt: what's typed into one answers it.
 * @param {Tab} tab
 * @param {() => boolean} wanted whether the line is still to go
 * @returns {Promise<void>}
 */
async function promptAnswered(tab, wanted) {
  while (wanted() && state.tabs.get(tab.id) === tab && tab.agent?.state === AGENT_STATE.needsInput) {
    await new Promise(resolve => { held.add(() => resolve(undefined)); });
  }
}

/** Those waiting look again: an agent moved on, or a terminal closed. */
function lookAgain() {
  const waiting = [...held];
  held.clear();
  for (const go of waiting) go();
}
on(EVENTS.agent, lookAgain);
on(EVENTS.tabClosed, lookAgain);
// One called off isn't wanted any more.
on(EVENTS.handOver, lookAgain);

/** Each terminal's line being typed now, so the next waits for its Enter. @type {WeakMap<Tab, Promise<unknown>>} */
const typing = new WeakMap();

/**
 * @typedef {{ ready?: () => boolean, wanted?: () => boolean, settle?: boolean, lines?: boolean }} TypeOptions ready: whether the agent can
 *   take it, asked right before it's typed, as the wait can be long; wanted: whether it's still to go, asked then and before
 *   its Enter; settle: it can be long, so Enter waits for the agent's screen (js/enterwait.js); lines: it keeps its lines
 */

/**
 * Types a line into a terminal's agent and sends it, after any line still being typed there.
 * @param {Tab} tab
 * @param {string} text
 * @param {TypeOptions} [options]
 * @returns {Promise<boolean>} once it's in: true; false when it was dropped: no agent is there, or it isn't wanted any more
 */
export function typeToAgent(tab, text, options) {
  noteTyped(tab, text);
  const typed = (typing.get(tab) ?? Promise.resolve()).then(() => typeLine(tab, text, options));
  typing.set(tab, typed);
  return typed;
}

/**
 * @param {Tab} tab
 * @param {string} text
 * @param {TypeOptions} [options]
 * @returns {Promise<boolean>} whether it was sent
 */
async function typeLine(tab, text, { ready = () => true, wanted = () => true, settle = false, lines = false } = {}) {
  await promptAnswered(tab, wanted);
  // Only into its agent: one that ended leaves its shell there, which would run the line as a command.
  if (state.tabs.get(tab.id) !== tab || !runningAgent(tab) || !wanted() || !ready()) return false;
  // Pasted, then Enter once the agent has taken it in (an Enter in the paste only adds a line).
  send(PAGE.input, { id: tab.id, data: `${PASTE.start}${lines ? text : text.replace(/\s*\r?\n\s*/g, ' ')}${PASTE.end}` });
  await beforeEnter(tab, true, settle);
  await promptAnswered(tab, wanted);
  // Its agent may have ended meanwhile: the Enter would run the line in its shell.
  if (state.tabs.get(tab.id) !== tab || !runningAgent(tab) || !wanted()) return false;
  send(PAGE.input, { id: tab.id, data: '\r' });
  return true;
}
