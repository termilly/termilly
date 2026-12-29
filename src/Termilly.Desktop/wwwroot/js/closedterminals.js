// @ts-check
// The terminals closed lately, as History keeps them (the host's list): for the sidebar's Recently closed group
// (js/sidebargrouprows.js). Asked for once, and again after the list changed; opening one again is js/palette.js.

import { on, emit, EVENTS } from './store.js';
import { send, onHost } from './host.js';
import { PAGE, HOST } from './protocol.js';

/** @typedef {import('./searchresults.js').HistoryEntry} HistoryEntry */

/** @type {HistoryEntry[]} */
let entries = [];
/** Whether the list here may be behind the host's, and whether it has been asked for since. */
let stale = true;
let asked = false;
/** Who waits for the host's list (freshClosedTerminals). @type {((entries: HistoryEntry[]) => void)[]} */
let waiting = [];

onHost(HOST.history, m => {
  entries = Array.isArray(m.entries) ? m.entries : [];
  stale = false;
  asked = false;
  const answered = waiting;
  waiting = [];
  for (const resolve of answered) resolve(closedTerminals());
  emit(EVENTS.sidebar);
});
// A terminal closed, or history was cleared: the group asks again when it is drawn.
on(EVENTS.history, () => {
  stale = true;
  emit(EVENTS.sidebar);
});

/** The closed terminals, latest first. Empty until the host answers; the sidebar draws again when it does. */
export function closedTerminals() {
  if (stale && !asked) {
    asked = true;
    send(PAGE.historyList);
  }
  return [...entries].sort((a, b) => b.closedAt - a.closedAt);
}

/**
 * The closed terminals, latest first, as the host has them now: asked for when the list here may be behind.
 * @returns {Promise<HistoryEntry[]>}
 */
export function freshClosedTerminals() {
  if (!stale) return Promise.resolve(closedTerminals());
  return new Promise(resolve => {
    waiting.push(resolve);
    closedTerminals();
  });
}

/** One of them, by its id. @param {string} id */
export const closedTerminal = id => entries.find(e => e.id === id) ?? null;

/** It was opened again: it leaves the list here at once (the host's list follows). @param {string} id */
export function closedTerminalUsed(id) {
  entries = entries.filter(e => e.id !== id);
  stale = true;
}
