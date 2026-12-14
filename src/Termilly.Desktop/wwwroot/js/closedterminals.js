// @ts-check
// The terminals closed lately, as History keeps them (the host's list): for the sidebar's Recently closed group
// (js/sidebargrouprows.js). Asked for once, and again after the list changed; opening one again is js/palette.js.

import { on, emit, EVENTS } from './store.js';
import { send, onHost } from './host.js';
import { PAGE, HOST } from './protocol.js';

/** @typedef {import('./palette.js').HistoryEntry} HistoryEntry */

/** @type {HistoryEntry[]} */
let entries = [];
/** Whether the list here may be behind the host's, and whether it has been asked for since. */
let stale = true;
let asked = false;

onHost(HOST.history, m => {
  entries = Array.isArray(m.entries) ? m.entries : [];
  stale = false;
  asked = false;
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

/** One of them, by its id. @param {string} id */
export const closedTerminal = id => entries.find(e => e.id === id) ?? null;

/** It was opened again: it leaves the list here at once (the host's list follows). @param {string} id */
export function closedTerminalUsed(id) {
  entries = entries.filter(e => e.id !== id);
  stale = true;
}
