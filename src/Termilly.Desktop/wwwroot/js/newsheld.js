// @ts-check
// Whether an agent's finish is news yet: not while it waits for what it started, as it goes on by itself with the result,
// and not a worker's, whose report its starter's chat shows. Its question or error always is, and a team member's finish
// is its team's business (js/inboxhistory.js). Only rules here; js/agentnews.js lets the news out.

import { AGENT_STATE } from './constants.js';
import { SECOND_MS } from './util.js';
import { isLive } from './workerrules.js';

/**
 * How long after what it waited for ended an agent may take to go on by itself, before its finish is told. Claude Code takes 2 seconds, and more
 * than 3 one time in ten.
 */
export const GOES_ON_MS = 6 * SECOND_MS;

/**
 * How many workers an agent started are still at it: it goes on once they report.
 * @param {Tab} tab
 * @param {Iterable<Tab>} tabs every terminal
 */
export const liveWorkers = (tab, tabs) => [...tabs].filter(t => t.worker?.parent === tab.id && !t.worker.toCard && isLive(t.worker.state)).length;

/**
 * Whether a finish waits for more than the agent to go on: its workers are at it, or it's a worker's own.
 * @param {Tab} tab
 * @param {Iterable<Tab>} tabs every terminal
 * @param {boolean} starterHears whether it's a worker whose starter's agent runs
 */
export const staysHeld = (tab, tabs, starterHears) => starterHears || liveWorkers(tab, tabs) > 0;

/**
 * Whether an agent's news waits.
 * @param {Tab} tab
 * @param {Iterable<Tab>} tabs every terminal
 * @param {{ starterHears: boolean, mayGoOn: boolean }} now mayGoOn: its background work just ended
 */
export const isNewsHeld = (tab, tabs, { starterHears, mayGoOn }) => tab.agent?.state === AGENT_STATE.done && !tab.team
  && (mayGoOn || staysHeld(tab, tabs, starterHears));
