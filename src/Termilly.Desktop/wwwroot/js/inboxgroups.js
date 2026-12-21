// @ts-check
// The notification center's groups by status (js/inboxpanel.js draws them): All shows Needs you, Errors, Done and
// Schedules, each folding away on its own, Needs you first and never cleared (it goes as it's answered). The Done and
// Errors tabs show their rows by day, with their Clear on the first day's line, and under them the Schedules group with
// the runs that worked (Done) or failed (Errors).

import { escapeHtml, ICONS } from './ui.js';
import { byId, titleIconHtml, SCHEDULES_BUTTON_ID } from './dom.js';
import { STATUS, DOT, byDay } from './inboxhistory.js';

export { DOT };

/**
 * A row: when, its markup, what clearing it clears, its group, its terminal, how its dot looks, whether it's unread,
 * and whether it waits on the user (Clear leaves those: they go once answered).
 * @typedef {{ at: number, html: string, key: string, status: string, tabId: string | null, dot: string,
 *   unread: boolean, waiting: boolean }} Entry
 */

/** The groups in All, in order: their status, their name, and the class that colours it. */
const GROUPS = Object.freeze([
  { status: STATUS.needs, name: 'Needs you', cls: 'needs' },
  { status: STATUS.error, name: 'Errors', cls: 'errors' },
  { status: STATUS.done, name: 'Done', cls: 'done' },
  { status: STATUS.usage, name: 'Limits', cls: '' },
  { status: STATUS.schedule, name: 'Schedules', cls: '' },
]);
const SCHEDULES_GROUP = /** @type {{ status: string, name: string, cls: string }} */ (GROUPS.at(-1));

/**
 * A group: its status, what shows before its name, its name, its colour, and its rows.
 * @typedef {{ status: string, lead: string, name: string, cls: string, rows: Entry[] }} Group
 */

/**
 * A group's rows in their order: what needs the user waiting longest first, the rest newest first.
 * @param {Entry[]} entries newest first
 * @param {string} status
 */
export function rowsOf(entries, status) {
  const rows = entries.filter(e => e.status === status);
  return status === STATUS.needs ? rows.reverse() : rows;
}

/**
 * The groups with rows, in order.
 * @param {Entry[]} entries newest first
 * @returns {Group[]}
 */
export function groupsOf(entries) {
  return GROUPS.map(g => groupOf(g, rowsOf(entries, g.status))).filter(g => g.rows.length);
}

/**
 * A group with these rows; the Schedules group has the Schedules button's icon before its name.
 * @param {{ status: string, name: string, cls: string }} g
 * @param {Entry[]} rows
 * @returns {Group}
 */
const groupOf = (g, rows) => ({ ...g, lead: g.status === STATUS.schedule ? titleIconHtml(byId(SCHEDULES_BUTTON_ID)) : '', rows });

/**
 * The schedule runs the Done tab (they worked) or the Errors tab (they failed) shows; none on another.
 * @param {Entry[]} entries newest first
 * @param {string} status
 */
export function schedulesOn(entries, status) {
  if (status !== STATUS.done && status !== STATUS.error) return [];
  return rowsOf(entries, STATUS.schedule).filter(e => (e.dot === DOT.error) === (status === STATUS.error));
}

/**
 * The Schedules group with the runs a Done or Errors tab shows, or null when it has none.
 * @param {Entry[]} entries newest first
 * @param {string} status
 * @returns {Group | null}
 */
export function schedulesGroupOn(entries, status) {
  const rows = schedulesOn(entries, status);
  return rows.length ? groupOf(SCHEDULES_GROUP, rows) : null;
}

/** @param {string} id the group's status, escaped */
const groupClearHtml = id => `<button class="inbox-group-clear" data-clear-group="${id}" data-f="clear:${id}">Clear</button>`;

/**
 * A group's head (a click folds it; its Clear clears what it shows) and, unless folded, its rows.
 * @param {Group} g
 * @param {boolean} folded
 */
export function groupHtml(g, folded) {
  const id = escapeHtml(g.status);
  const clears = g.rows.some(e => !e.waiting);
  return `<section class="inbox-group${g.cls ? ` ${g.cls}` : ''}${folded ? ' folded' : ''}" data-group="${id}">
    <div class="inbox-group-head">
      <button class="inbox-group-fold" data-fold="${id}" data-f="fold:${id}" aria-expanded="${!folded}">${folded ? ICONS.chevronRight : ICONS.chevronDown}${g.lead}<span class="name">${escapeHtml(g.name)}</span><span class="inbox-group-count">${g.rows.length}</span></button>
      ${clears ? groupClearHtml(id) : ''}
    </div>
    ${folded ? '' : g.rows.map(r => r.html).join('')}
  </section>`;
}

/**
 * Done or Errors on its own tab: the rows under their days, the first day's line with the Clear for them all (the tab
 * says how many).
 * @param {string} status
 * @param {Entry[]} rows newest first
 * @param {number} now
 */
export function historyHtml(status, rows, now) {
  const id = escapeHtml(status);
  const days = byDay(rows, now).map((d, i) => `<div class="inbox-day"><span>${escapeHtml(d.label)}</span>${i ? '' : groupClearHtml(id)}</div>${d.rows.map(r => r.html).join('')}`);
  return `<div class="inbox-history">${days.join('')}</div>`;
}
