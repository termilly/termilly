// @ts-check
// What each terminal's agent was allowed without the user being asked ("Allow everything"): by the host's permission
// hook (agent:allowed), or by an answer typed at its prompt (js/alloweverything.js). Counted and listed from the header's
// mark (js/allowmark.js). In memory only, gone with the terminal.

import { state, emit, EVENTS } from './store.js';
import { onHost } from './host.js';
import { HOST } from './protocol.js';

/** @typedef {{ tool: string | null, what: string | null, at: number }} Allowed what ran: the tool, its command or file, and when */

/** How many a terminal's list keeps, the newest; the count goes on. */
export const KEPT_ALLOWED = 500;
/** How much of a long command the list keeps (characters). */
const MAX_WHAT = 2000;

/** @type {WeakMap<Tab, { count: number, items: Allowed[] }>} */
const lists = new WeakMap();

/** @param {Tab} tab @returns {{ count: number, items: readonly Allowed[] }} the newest last */
export const allowedOf = tab => lists.get(tab) ?? { count: 0, items: [] };

/**
 * What the terminal's agent asks now, or last worked on: a permission request names a file only through the tool call before it.
 * @param {Tab} tab
 * @param {string | null} [tool] the tool asked for, when known
 */
export function askedOf(tab, tool = tab.agent?.tool ?? null) {
  const agent = tab.agent;
  return { tool, what: (agent?.tool === tool ? agent?.asked ?? agent?.target : null) ?? null };
}

/**
 * @param {Tab} tab
 * @param {string | null} tool
 * @param {string | null} what
 */
export function noteAllowed(tab, tool, what) {
  const { count, items } = allowedOf(tab);
  const item = { tool, what: what?.slice(0, MAX_WHAT) ?? null, at: Date.now() };
  lists.set(tab, { count: count + 1, items: [...items, item].slice(-KEPT_ALLOWED) });
  emit(EVENTS.allowed, tab);
}

onHost(HOST.agentAllowed, m => {
  const tab = state.tabs.get(m.id);
  if (tab) noteAllowed(tab, m.tool ?? null, m.what ?? askedOf(tab, m.tool ?? null).what);
});
