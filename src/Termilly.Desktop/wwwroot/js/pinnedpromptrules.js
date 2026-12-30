// @ts-check
// The prompts sent to new agents that the user pinned beside their chat in Focus, rules only: which are at a side, in
// which order, and where one lands. Each keeps its own place (SentPrompt.pinned), saved with its chat.

import { movedBefore } from './listorder.js';

/** @typedef {import('./focussiderules.js').Side} Side */

/** On a sent prompt's card in the chat: its pin, and the line a pinned one leaves there. */
export const PIN_TOGGLE = 'data-pin-toggle';
export const PIN_FIND = 'data-pin-find';

/** The prompts pinned at a side, from the top. @param {SentPrompt[]} sent @param {Side} side */
export const pinnedAt = (sent, side) => sent.filter(s => s.pinned?.side === side).sort((a, b) => (a.pinned?.place ?? 0) - (b.pinned?.place ?? 0));

/**
 * A side's order with one pinned there, before another or last.
 * @param {SentPrompt[]} sent @param {SentPrompt} one @param {Side} side @param {SentPrompt | null} [before]
 */
export function pinOrder(sent, one, side, before = null) {
  const here = pinnedAt(sent, side);
  return movedBefore(here.includes(one) ? here : [...here, one], one, before);
}

/** Its side's order with one a step up or down; null at that end. @param {SentPrompt[]} sent @param {SentPrompt} one @param {boolean} up */
export function stepOrder(sent, one, up) {
  if (!one.pinned) return null;
  const here = pinnedAt(sent, one.pinned.side), at = here.indexOf(one), other = here[at + (up ? -1 : 1)];
  if (!other) return null;
  return up ? movedBefore(here, one, other) : movedBefore(here, other, one);
}
