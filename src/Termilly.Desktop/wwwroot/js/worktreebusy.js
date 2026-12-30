// @ts-check
// Whether an agent in a worktree is still at it, so its done card (js/worktreedone.js) and its Needs you row
// (js/worktreeasks.js) ask nothing yet: it works, its background tasks run, or they just ended and it may go on.

import { runningBackground } from './store.js';
import { isAgentWorking } from './agentline.js';
import { SECOND_MS } from './util.js';

/** How long after its last task ended an agent may take to go on by itself: asked sooner, the question would come and go. */
export const GOES_ON_MS = 3 * SECOND_MS;

/** The terminals whose tasks just ended. @type {WeakMap<Tab, ReturnType<typeof setTimeout>>} */
const mayGoOn = new WeakMap();

/** Whether a terminal's tasks just ended, and its agent may go on by itself. @param {Tab} tab */
export const isWaitingToGoOn = tab => mayGoOn.has(tab);

/** The terminals a line is being typed to, which their agent goes on with. @type {WeakMap<Tab, Promise<boolean>>} */
const told = new WeakMap();
/** Whether a line is being typed to a terminal's agent. @param {Tab} tab */
export const isTold = tab => told.has(tab);
let stayedQuiet = (/** @type {Tab} */ _tab) => {};

/** @param {Tab} tab */
export const isBusy = tab => isAgentWorking(tab) || runningBackground(tab) > 0 || isWaitingToGoOn(tab) || told.has(tab);

/** What runs when an agent that was told something didn't go on with it (js/worktreedone.js). @param {(tab: Tab) => void} fn */
export function onStayedQuiet(fn) {
  stayedQuiet = fn;
}

/**
 * A line goes to a terminal's agent, whose turn it starts: until it has begun, the agent counts as busy.
 * @param {Tab} tab
 * @param {Promise<boolean>} typed whether the line got to it
 */
export async function goesOnWith(tab, typed) {
  told.set(tab, typed);
  const sent = await typed.catch(() => false);
  if (told.get(tab) !== typed) return; // a later line: its own wait follows
  told.delete(tab);
  if (isAgentWorking(tab)) return;
  if (sent) waitToGoOn(tab, () => stayedQuiet(tab));
  else stayedQuiet(tab);
}

/** Its agent went on, or its tasks run again: the wait is over. @param {Tab} tab */
export function stopWaiting(tab) {
  clearTimeout(mayGoOn.get(tab));
  mayGoOn.delete(tab);
}

/**
 * A terminal's last background task ended: gives its agent the time to go on.
 * @param {Tab} tab
 * @param {() => void} stayed it didn't
 */
export function waitToGoOn(tab, stayed) {
  stopWaiting(tab);
  mayGoOn.set(tab, setTimeout(() => {
    mayGoOn.delete(tab);
    stayed();
  }, GOES_ON_MS));
}
