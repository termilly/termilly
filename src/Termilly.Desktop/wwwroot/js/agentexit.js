// @ts-check
// Ends the agent in a terminal and leaves its shell: with its own command, as hibernating does (js/hibernate.js), and for
// one that has to make place for another (js/agentswitch.js) with Ctrl+C when that isn't enough.

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { state, runningAgent } from './store.js';
import { beforeEnter } from './enterwait.js';
import { agentKind } from './agentkinds.js';

/** Clears anything half-typed at the agent's prompt, and how long after it the command is typed. */
const CLEAR_KEY = '\x1b';
const EXIT_DELAY_MS = 150;
const CTRL_C = '\x03';
const ENTER = '\r';
/** How long the agent's own command gets, how often it's looked at, and how often Ctrl+C is pressed after that. */
const LEAVES_MS = 10_000;
const LOOK_MS = 250;
const PRESSES = 6;
/** Two of them within this time end an agent that asks for a second one. */
const BETWEEN_PRESSES_MS = 600;

/** @param {number} ms */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Types an agent's own command that ends it. Its Enter goes after it, as the API types a prompt: Codex takes text and
 * Enter written together for a paste, and the Enter only makes a new line there.
 * Nothing more once it has left by itself: its shell would run it.
 * @param {Tab} tab
 */
export async function typeExit(tab) {
  const kind = runningAgent(tab);
  const isThere = () => state.tabs.has(tab.id) && !!kind && runningAgent(tab) === kind;
  send(PAGE.input, { id: tab.id, data: CLEAR_KEY });
  await pause(EXIT_DELAY_MS);
  if (!isThere()) return;
  send(PAGE.input, { id: tab.id, data: agentKind(kind).exit ?? '' });
  await beforeEnter(tab);
  if (isThere()) send(PAGE.input, { id: tab.id, data: ENTER });
}

/** Whether no agent runs in it any more, nor a command that may still start one: its shell is at its prompt. @param {Tab} tab */
const hasLeft = tab => (!runningAgent(tab) && !tab.command) || tab.exited || !state.tabs.has(tab.id);

/** @param {Tab} tab @param {number} ms */
async function leaves(tab, ms) {
  for (const until = Date.now() + ms; !hasLeft(tab) && Date.now() < until;) await pause(LOOK_MS);
  return hasLeft(tab);
}

/**
 * Ends the agent in a terminal; its shell stays.
 * @param {Tab} tab
 * @param {{ atPrompt?: boolean }} [how] atPrompt: it's at its prompt, so its own command can be typed; one that is only
 *   starting may be asking something, which that would answer
 * @returns {Promise<boolean>} whether it left
 */
export async function endAgent(tab, { atPrompt = true } = {}) {
  if (hasLeft(tab)) return true;
  if (atPrompt) await typeExit(tab);
  if (atPrompt && await leaves(tab, LEAVES_MS)) return true;
  for (let i = 0; i < PRESSES && !hasLeft(tab); i++) {
    send(PAGE.input, { id: tab.id, data: CTRL_C });
    await leaves(tab, BETWEEN_PRESSES_MS);
  }
  return leaves(tab, LEAVES_MS);
}
