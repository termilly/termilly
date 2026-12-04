// @ts-check
// The notification center's groups by status (js/inboxpanel.js draws them): All shows Needs you, Errors, Done and
// Schedules, each folding away on its own, Needs you first and never cleared (it goes as it's answered). The Done and
// Errors tabs show their rows by day, under a bar with their Clear.

import { escapeHtml, ICONS } from './ui.js';
import { byId, titleIconHtml, SCHEDULES_BUTTON_ID } from './dom.js';
import { STATUS, byDay } from './inboxhistory.js';

/**
 * A row: when, its markup, what clearing it clears, its group, its terminal, how its dot looks, whether it's unread,
 * and whether it waits on the user (Clear leaves those: they go once answered).
 * @typedef {{ at: number, html: string, key: string, status: string, tabId: string | null, dot: string,
 *   unread: boolean, waiting: boolean }} Entry
 */

/** The dots: waiting for the user, an error, finished or answered, a schedule's run, an update. */
export const DOT = Object.freeze({ ask: 'ask', error: 'err', done: 'done', schedule: 'sched', info: 'info' });
/** The groups in All, in order: their status, their name, and the class that colours it. */
const GROUPS = Object.freeze([
  { status: STATUS.needs, name: 'Needs you', cls: 'needs' },
  { status: STATUS.error, name: 'Errors', cls: 'errors' },
  { status: STATUS.done, name: 'Done', cls: 'done' },
  { status: STATUS.schedule, name: 'Schedules', cls: '' },
]);
/** What a single group's bar says it holds. @type {Readonly<Record<string, string[]>>} */
const HOLDS = Object.freeze({ [STATUS.done]: ['finished', 'finished'], [STATUS.error]: ['error', 'errors'] });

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
  return GROUPS.map(g => ({
    ...g, lead: g.status === STATUS.schedule ? titleIconHtml(byId(SCHEDULES_BUTTON_ID)) : '', rows: rowsOf(entries, g.status),
  })).filter(g => g.rows.length);
}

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
      ${clears ? `<button class="inbox-group-clear" data-clear-group="${id}" data-f="clear:${id}">Clear</button>` : ''}
    </div>
    ${folded ? '' : g.rows.map(r => r.html).join('')}
  </section>`;
}

/**
 * Done or Errors on its own tab: a bar with how many and its Clear, then the rows under their days.
 * @param {string} status
 * @param {Entry[]} rows newest first
 * @param {number} now
 */
export function historyHtml(status, rows, now) {
  const [one, many] = HOLDS[status] ?? ['', ''];
  const id = escapeHtml(status);
  const bar = `<div class="inbox-tabbar"><span>${rows.length} ${rows.length === 1 ? one : many}</span><button class="inbox-group-clear" data-clear-group="${id}" data-f="clear:${id}">Clear</button></div>`;
  return bar + byDay(rows, now).map(d => `<div class="inbox-day">${escapeHtml(d.label)}</div>${d.rows.map(r => r.html).join('')}`).join('');
}
