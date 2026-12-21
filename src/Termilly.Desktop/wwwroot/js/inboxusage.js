// @ts-check
// A plan limit's news in the notification center (js/limitalerts.js): a click opens the Usage window and marks it read.

import { escapeHtml } from './ui.js';
import { DOT } from './inboxgroups.js';
import { STATUS } from './inboxhistory.js';
import { titleLineHtml, clearHtml } from './inboxrows.js';

/** @param {import('./inbox.js').ScheduleNote} n @returns {import('./inboxgroups.js').Entry} */
export function usageEntry(n) {
  const id = escapeHtml(n.id);
  const unread = !n.opened;
  const html = `<div class="inbox-row"><button class="inbox-item${unread ? ' unread' : ''}" data-usage data-opened="${id}" data-f="${id}:i">
    <span class="inbox-text">${titleLineHtml(null, n.title, n.at)}<span class="inbox-detail">${escapeHtml(n.detail)}</span></span>
  </button>${clearHtml(n.id)}</div>`;
  return { at: n.at, html, key: n.id, status: STATUS.usage, tabId: null, dot: DOT.info, unread, waiting: false };
}
