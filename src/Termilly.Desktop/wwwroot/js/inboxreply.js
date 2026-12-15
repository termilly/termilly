// @ts-check
// An agent's whole last reply in its notification (js/inboxrows.js draws the row): a chevron on the title line, as a
// schedule run has, opens it in place of the row's two lines, with its lists and marks, and Open chat and Copy under it.

import { escapeHtml, ICONS } from './ui.js';
import { markdownHtml } from './markdown.js';

/** A row's chevron, its Open chat (also on a closed terminal's row itself), and its Copy (js/inboxreplies.js answers them). */
export const REPLY_DATA = 'data-note-reply';
export const OPEN_CHAT_DATA = 'data-open-chat';
export const COPY_REPLY_DATA = 'data-copy-reply';
/** The question a closed terminal's row asks first when Restore closed sessions on click is off: its two buttons. */
export const RESTORE_DATA = 'data-restore';
export const RESTORE_CANCEL_DATA = 'data-restore-cancel';
const RESTORE_QUESTION = 'Restore session?';
const RESTORE = 'Restore';
const CANCEL = 'Cancel';
/** Up to how long a reply fits the row's two lines. */
const SHORT_REPLY_CHARS = 90;
const OPEN_TIP = 'Show the whole reply';
const FOLD_TIP = 'Fold';
const OPEN_CHAT = 'Open chat';
const COPY_TIP = 'Copy reply';

/**
 * The words a note's chevron opens: the whole reply the hook passed, or the note's own words when they were whole.
 * @param {{ reply?: string | null, detail: string }} n
 */
export const wholeReply = n => n.reply ?? n.detail;

/**
 * Whether a note says more than its row's two lines show.
 * @param {{ reply?: string | null, detail: string }} n
 */
export const hasMore = n => !!n.reply || n.detail.length > SHORT_REPLY_CHARS || n.detail.includes('\n');

/**
 * The chevron by the row's title.
 * @param {string} key escaped
 * @param {boolean} open
 */
export function chevronHtml(key, open) {
  const tip = open ? FOLD_TIP : OPEN_TIP;
  return `<button class="pane-btn inbox-expand${open ? ' open' : ''}" ${REPLY_DATA}="${key}" data-f="${key}:o" title="${tip}" aria-label="${tip}" aria-expanded="${open}">${ICONS.chevronDown}</button>`;
}

/**
 * The whole reply under the row, with Open chat when there's a terminal or a conversation to go to, and Copy.
 * @param {string} key escaped
 * @param {string} reply
 * @param {boolean} canChat
 */
export function replyHtml(key, reply, canChat) {
  const chat = canChat ? `<button class="inbox-link" ${OPEN_CHAT_DATA}="${key}" data-f="${key}:c">${OPEN_CHAT}</button>` : '<span></span>';
  return `<div class="inbox-run-output"><div class="inbox-said">${markdownHtml(reply)}</div><div class="inbox-output-tools">${chat}
    <button class="pane-btn" ${COPY_REPLY_DATA}="${key}" data-f="${key}:y" title="${COPY_TIP}" aria-label="${COPY_TIP}">${ICONS.copy}</button></div></div>`;
}

/** What a closed terminal's row says by its name. */
const CLOSED = 'closed';
export const closedHtml = () => `<span class="inbox-closed">${CLOSED}</span>`;

/** @param {string} key */
export const openChatAttr = key => ` ${OPEN_CHAT_DATA}="${escapeHtml(key)}"`;

/**
 * Under a closed terminal's row: whether to bring its conversation back, where a Needs you row has Allow and Deny.
 * @param {string} key escaped
 */
export const restoreAskHtml = key => `<div class="inbox-answer inbox-restore"><span class="inbox-restore-q">${RESTORE_QUESTION}</span>
  <button class="btn small primary" ${RESTORE_DATA}="${key}" data-f="${key}:rs">${RESTORE}</button><button class="btn small" ${RESTORE_CANCEL_DATA}="${key}" data-f="${key}:rc">${CANCEL}</button></div>`;
