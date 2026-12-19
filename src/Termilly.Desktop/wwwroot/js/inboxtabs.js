// @ts-check
// The notification center's tabs (js/inboxpanel.js): All shows the groups (Needs you, Errors, Done, Schedules), each
// other tab one of them on its own (Done and Errors with the schedule runs that worked or failed). Each shows how many rows it lists, read or not, so a tab with rows never looks empty.
import { STATUS, DOT } from './inboxhistory.js';
import { countCircleHtml, COUNT_KIND } from './countcircles.js';

/** The notification center's tabs. */
export const INBOX_TAB = Object.freeze({ all: 'all', needs: 'needs', done: 'done', errors: 'errors' });
const LABEL = Object.freeze({ [INBOX_TAB.all]: 'All', [INBOX_TAB.needs]: 'Needs you', [INBOX_TAB.done]: 'Done', [INBOX_TAB.errors]: 'Errors' });

/**
 * What the tabs count: the rows each lists.
 * @typedef {{ needs: number, done: number, errors: number }} TabCounts
 */

/**
 * How many rows each tab lists: Done and Errors also list the schedule runs that worked or failed.
 * @param {{ status: string, dot?: string }[]} rows the notification center's rows
 * @returns {TabCounts}
 */
export const tabCountsOf = rows => {
  const count = (/** @type {string} */ status) => rows.filter(r => r.status === status).length;
  const failedRuns = rows.filter(r => r.status === STATUS.schedule && r.dot === DOT.error).length;
  const runs = count(STATUS.schedule);
  return { needs: count(STATUS.needs), done: count(STATUS.done) + runs - failedRuns, errors: count(STATUS.error) + failedRuns };
};

/**
 * The tab the panel shows: the one picked, or All (nothing picked yet, or a tab from before: Terminals, Teams).
 * @param {string | undefined} picked the tab saved in the panel's state
 */
export const shownTab = picked => (/** @type {string[]} */ (Object.values(INBOX_TAB)).includes(picked ?? '') ? /** @type {string} */ (picked) : INBOX_TAB.all);

/**
 * A tab's count: amber for what needs the user, green for what's done, red for errors; none at 0.
 * @param {string} tab
 * @param {TabCounts} counts
 */
function countHtml(tab, counts) {
  if (tab === INBOX_TAB.needs) return counts.needs ? ` ${countCircleHtml(COUNT_KIND.needs, counts.needs)}` : '';
  if (tab === INBOX_TAB.done) return counts.done ? ` ${countCircleHtml(COUNT_KIND.done, counts.done)}` : '';
  if (tab === INBOX_TAB.errors) return counts.errors ? ` ${countCircleHtml(COUNT_KIND.errors, counts.errors)}` : '';
  return '';
}

/**
 * The tabs, the one shown marked.
 * @param {string} shown
 * @param {TabCounts} counts
 */
export const tabsHtml = (shown, counts) => `<div class="seg inbox-tabs" role="tablist">${Object.values(INBOX_TAB).map(tab =>
  `<button class="${tab === shown ? 'on' : ''}" data-inbox-tab="${tab}" data-f="tab:${tab}" role="tab" aria-selected="${tab === shown}">${LABEL[tab]}${countHtml(tab, counts)}</button>`).join('')}</div>`;
