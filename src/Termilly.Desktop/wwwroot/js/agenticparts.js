// @ts-check
// What the parts of a workspace's item in Agentic share (js/agenticpane.js, js/agentictimeline.js): what they draw it from,
// what a click on them does, and what the user folded.

import { escapeHtml, ICONS } from './ui.js';

/** @typedef {import('./agenticrules.js').News} News */
/** A terminal's row as the list draws it: under another one, what's folded under it, and what ends it. @typedef {(tab: Tab, child: boolean, folded: Tab[], end: string) => string} RowHtml */
/** What a workspace shows now. only: the agent whose news alone show. @typedef {{ ws: Workspace, chat: Tab, news: News[], only: string | null, rowHtml: RowHtml }} Shown */

/** What a click does (data-*): folds something by its key, opens an agent's news, goes to a terminal, answers a question, shows the changes, everyone's events again, or the time line another way. */
export const ATTR = Object.freeze({
  fold: 'data-ag-fold', kid: 'data-ag-kid', go: 'data-ag-go', pick: 'data-ag-pick', changes: 'data-ag-changes', all: 'data-ag-all', by: 'data-ag-by',
});
/** What the time line counts. */
export const EVENT = 'event';

/** What the user opened (true) or folded, by workspace and key; the rest stands as it starts. @type {Map<string, boolean>} */
const folds = new Map();
const foldKey = (/** @type {string} */ ws, /** @type {string} */ key) => `${ws}/${key}`;

/** @param {string} ws @param {string} key @param {boolean} open */
export const setFold = (ws, key, open) => { folds.set(foldKey(ws, key), open); };
/** @param {Pick<Shown, 'ws'>} shown @param {string} key @param {boolean} [start] */
export const isOpen = ({ ws }, key, start = false) => folds.get(foldKey(ws.id, key)) ?? start;

export const chevron = (/** @type {boolean} */ open) => `<span class="ag-chev${open ? ' open' : ''}">${ICONS.rowChevron}</span>`;
export const foldAttributes = (/** @type {string} */ key, /** @type {boolean} */ open) => `${ATTR.fold}="${escapeHtml(key)}" aria-expanded="${open}"`;

/** A group's heading, which folds it. @param {Shown} shown @param {string} key @param {string} name @param {string} end @param {boolean} start */
export function capHtml(shown, key, name, end, start) {
  const open = isOpen(shown, key, start);
  return `<button class="ag-cap" ${foldAttributes(key, open)}>${chevron(open)}<span>${name}</span>${end}</button>`;
}
