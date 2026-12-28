// @ts-check
// Types a long prompt of several lines into an agent that has only just started (js/handover.js). One still drawing its
// first screens takes a long text key by key: Codex lost its new lines and question marks, and took the Enter for one
// more line. So it waits until the screen is still, and looks whether the turn began.

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { state, runningAgent } from './store.js';
import { typeToAgent } from './agenttyping.js';

/** The screen is still once nothing was drawn for this long, and is waited for this long at most (a spinner never is). */
const STILL_MS = 2500;
const STILL_MOST_MS = 15_000;
/** How long the agent gets to say its turn began, and how often it's looked at. */
const BEGINS_MS = 6000;
const LOOK_MS = 250;

/** @param {number} ms */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Waits until nothing was drawn in a terminal for a while.
 * @param {Tab} tab
 * @param {number} still
 * @param {number} most
 */
export async function screenStill(tab, still, most) {
  let drawnAt = Date.now();
  const until = drawnAt + most;
  const writes = tab.view?.term?.onWriteParsed(() => { drawnAt = Date.now(); });
  while (Date.now() < until && Date.now() - drawnAt < still && state.tabs.has(tab.id)) await pause(LOOK_MS);
  writes?.dispose();
}

/** Whether its first turn began in time. @param {Tab} tab */
async function begins(tab) {
  for (const until = Date.now() + BEGINS_MS; Date.now() < until; await pause(LOOK_MS)) if (tab.agent?.hadTurn) return true;
  return false;
}

/**
 * @param {Tab} tab
 * @param {string} text its first prompt
 * @param {() => boolean} wanted whether it's still to go
 * @param {() => boolean} asks whether the agent asks something as it starts, which the text would answer
 * @returns {Promise<boolean>} whether it went
 */
export async function typeFirstLong(tab, text, wanted, asks) {
  do await screenStill(tab, STILL_MS, STILL_MOST_MS); while (asks() && wanted() && runningAgent(tab));
  if (!await typeToAgent(tab, text, { settle: true, lines: true, wanted: () => wanted() && !asks() })) return false;
  // Its Enter only added a line: once more. On an empty line, of an agent that doesn't say its turns, it does nothing.
  const began = await begins(tab);
  // It ended meanwhile: its shell is there now.
  if (!state.tabs.has(tab.id) || !runningAgent(tab)) return false;
  if (!began && wanted() && !asks()) send(PAGE.input, { id: tab.id, data: '\r' });
  return true;
}
