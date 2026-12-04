// @ts-check
// The notification center's tabs (js/inboxpanel.js): All shows the groups (Needs you, Errors, Done, Schedules), each
// other tab one of them on its own. Needs you always shows how many wait; Done and Errors how many are unread.

/** The notification center's tabs. */
export const INBOX_TAB = Object.freeze({ all: 'all', needs: 'needs', done: 'done', errors: 'errors' });
const LABEL = Object.freeze({ [INBOX_TAB.all]: 'All', [INBOX_TAB.needs]: 'Needs you', [INBOX_TAB.done]: 'Done', [INBOX_TAB.errors]: 'Errors' });

/**
 * What the tabs count: what needs the user, and what's unread in Done and in Errors.
 * @typedef {{ needs: number, done: number, errors: number }} TabCounts
 */

/**
 * The tab the panel shows: the one picked, or All (nothing picked yet, or a tab from before: Terminals, Teams).
 * @param {string | undefined} picked the tab saved in the panel's state
 */
export const shownTab = picked => (/** @type {string[]} */ (Object.values(INBOX_TAB)).includes(picked ?? '') ? /** @type {string} */ (picked) : INBOX_TAB.all);

/**
 * A tab's count: amber for what needs the user, grey for what's unread; none at 0.
 * @param {string} tab
 * @param {TabCounts} counts
 */
function countHtml(tab, counts) {
  if (tab === INBOX_TAB.needs) return counts.needs ? ` <span class="tm-need">${counts.needs}</span>` : '';
  const n = tab === INBOX_TAB.done ? counts.done : tab === INBOX_TAB.errors ? counts.errors : 0;
  return n ? ` <span class="inbox-tab-n">${n}</span>` : '';
}

/**
 * The tabs, the one shown marked.
 * @param {string} shown
 * @param {TabCounts} counts
 */
export const tabsHtml = (shown, counts) => `<div class="seg inbox-tabs" role="tablist">${Object.values(INBOX_TAB).map(tab =>
  `<button class="${tab === shown ? 'on' : ''}" data-inbox-tab="${tab}" data-f="tab:${tab}" role="tab" aria-selected="${tab === shown}">${LABEL[tab]}${countHtml(tab, counts)}</button>`).join('')}</div>`;
