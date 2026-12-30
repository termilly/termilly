// @ts-check
// An agent asked from its done card (js/worktreedone.js) to resolve the conflicts with the base: while it is at it the
// card says so, in each chat it is in, and once its turn ends the card is back with what the branch holds then.

import { isBusy, isTold, goesOnWith } from './worktreebusy.js';
import { heldWords } from './worktreeheld.js';
import { agentKind } from './agentkinds.js';
import { runningAgent } from './store.js';
import { AGENT_STATE } from './constants.js';
import { SECOND_MS } from './util.js';
import { progressHtml } from './worktreedonecard.js';

const NEEDS_YOU = 'Needs you';
/** A turn that begins later than this after the prompt was typed isn't its own: the agent never took it. */
const BEGINS_WITHIN_MS = 30 * SECOND_MS;

/** The agents asked: when, and whether their turn on it began and ended. @type {WeakMap<Tab, { base: string, at: number, began: boolean, ended: boolean }>} */
const asked = new WeakMap();

/**
 * The agent is being asked.
 * @param {Tab} tab
 * @param {string} base the branch it conflicts with
 * @param {unknown} typed what typing the prompt gives: false when the agent didn't take it
 */
export async function resolvingAsked(tab, base, typed) {
  asked.set(tab, { base, at: Date.now(), began: false, ended: false });
  const sent = Promise.resolve(typed).then(took => took !== false).catch(e => {
    asked.delete(tab);
    throw e;
  }).then(took => {
    if (!took) asked.delete(tab);
    return took;
  });
  await goesOnWith(tab, sent);
  await sent;
  // Typing can wait long, for an open permission prompt.
  const ask = asked.get(tab);
  if (ask) ask.at = Date.now();
}

/**
 * An agent works: when it was asked, that is what on, unless the user prompted it for something else since.
 * @param {Tab} tab
 * @param {boolean} prompted a prompt began it, not the agent going on by itself
 */
export function resolvingBegan(tab, prompted) {
  const ask = asked.get(tab);
  if (!ask) return;
  const another = ask.ended && prompted, late = !ask.began && !isTold(tab) && Date.now() - ask.at > BEGINS_WITHIN_MS;
  if (another || late) asked.delete(tab);
  else ask.began = true;
}

/** An agent's turn ended. @param {Tab} tab */
export function resolvingEnded(tab) {
  const ask = asked.get(tab);
  if (ask?.began) ask.ended = true;
}

/** Git was looked at: with the turn over, the card says what it found. @param {Tab} tab */
export function resolvingLooked(tab) {
  if (asked.get(tab)?.began && !isBusy(tab)) asked.delete(tab);
}

/** Whether a terminal's agent is at its conflicts, or git isn't looked at yet since. @param {Tab} tab */
export const isResolving = tab => !!asked.get(tab) && (!!asked.get(tab)?.began || isBusy(tab));

/**
 * The card meanwhile.
 * @param {Tab} tab
 * @param {string} job what the branch holds
 */
export function resolvingHtml(tab, job) {
  const agent = agentKind(runningAgent(tab) ?? '').short;
  const says = tab.agent?.state === AGENT_STATE.needsInput ? NEEDS_YOU : heldWords(tab);
  return progressHtml(tab.worktree?.branch ?? '', job, { steps: [`${agent} is resolving the conflicts with ${asked.get(tab)?.base}`], at: 0 }, says);
}
