// @ts-check
// What the parts of a workspace's balloon in Agentic share (js/agenticpane.js, js/agenticsubs.js, js/agentictimeline.js): what they draw it from,
// what a click on them does, and what the user folded.

import { escapeHtml, ICONS } from './ui.js';

/** @typedef {import('./agenticrules.js').News} News */
/** What a balloon shows: its chat, and the news noted of it. @typedef {{ ws: Workspace, chat: Tab, news: News[] }} Shown */

/** What a click does (data-*): folds something by its key, goes to a terminal, answers a question, shows the changes, the time line another way, or the balloon's menu. */
export const ATTR = Object.freeze({
  fold: 'data-ag-fold', go: 'data-ag-go', pick: 'data-ag-pick', changes: 'data-ag-changes', by: 'data-ag-by', menu: 'data-ag-menu',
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

/** What folds a part of the balloon, its arrow after its name. @param {string} key @param {boolean} open @param {string} name @param {string} [count] */
export const foldHtml = (key, open, name, count = '') => `<button class="ag-fold" ${foldAttributes(key, open)}>${name}${count && ` <i>${count}</i>`}${chevron(open)}</button>`;
