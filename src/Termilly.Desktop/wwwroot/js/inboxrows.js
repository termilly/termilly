// @ts-check
// The notification center's rows: where it's from (a terminal's badge, name and workspace, or a team run and who in
// it), how old it is and what it says. Its tab or its group says what it is. What needs the user gets its answer under it (Allow, Deny,
// a reply box, Preview), or Acknowledge when nothing is left to answer; a finish or an error its × and, once clicked,
// dimmed. Agents' questions are js/questioncards.js, team runs' asks js/teaminbox.js.

import { state, tabTitle, wsById } from './store.js';
import { isLive } from './inbox.js';
import { awaitsPermission, isWaiting, ANSWER } from './agentanswer.js';
import { tabBadgeHtml, escapeHtml, cssColor, ICONS } from './ui.js';
import { AGENT_STATE } from './constants.js';
import { offersAllowAll, allowAllHtml } from './allowallbutton.js';
import { memberOffersAllowAll } from './teamallow.js';
import { DOT } from './inboxgroups.js';
import { STATUS, isDimmed } from './inboxhistory.js';
import { TEAM_OPEN, TEAM_SUMMARY } from './teamevents.js';
import { iconHtml, TEAM_ICON } from './teamviews.js';
import { plainWordsHtml } from './markdown.js';
import { chatTabOf, chatOf } from './inboxchat.js';
import { hasMore, wholeReply, chevronHtml, replyHtml, closedHtml, openChatAttr, restoreAskHtml } from './inboxreply.js';

export { REPLY_DATA, OPEN_CHAT_DATA, COPY_REPLY_DATA } from './inboxreply.js';
import { SECOND_MS, DAY_S, MINUTE_S, HOUR_S } from './util.js';

/**
 * What a row needs from the panel: what was typed in a box (by its key), why an answer failed, whether one is being
 * sent now, a team history row's buttons while its ask is open (js/teaminbox.js), whether a note's whole reply is open,
 * and the terminal a note belongs to now (js/inboxchat.js chatTabOf).
 * @typedef {{ draft: (key: string) => string, failure: (key: string) => string | undefined, busy: (key: string) => boolean,
 *   teamExtra: (team: { run: string, item?: string }) => string, replyOpen?: (key: string) => boolean,
 *   tabOf?: (n: import('./inbox.js').Note) => Tab | null, restoreAsking?: (key: string) => boolean }} RowContext
 */

/** How long an entry's age reads "now", in seconds. */
const NOW_BELOW_S = 45;
const NOW_LABEL = 'now';
const CLEAR_LABEL = 'Clear';
const ACKNOWLEDGE = 'Acknowledge';
/** What a seen row says after its words: watched as it happened, or opened since. */
const SEEN = Object.freeze({ watched: 'Seen: you were looking', opened: 'Seen' });
/** A terminal's permission row's "Allow all from now on" (inboxpanel.js answers it). */
export const ALLOW_ALL_DATA = 'data-allow-all';
/** The tooltip of an entry's Preview button. */
const PREVIEW_TIP = 'Why it needs you: all the agent asks';

/**
 * "now", "4m", "2h", "3d": how long ago.
 * @param {number | null | undefined} at
 */
export function age(at) {
  const s = Math.max(0, (Date.now() - (at ?? Date.now())) / SECOND_MS);
  if (s < NOW_BELOW_S) return NOW_LABEL;
  if (s < HOUR_S) return `${Math.round(s / MINUTE_S)}m`;
  if (s < DAY_S) return `${Math.round(s / HOUR_S)}h`;
  return `${Math.round(s / DAY_S)}d`;
}

/** @param {number} at */
export const ageHtml = at => `<span class="inbox-age">${age(at)}</span>`;

/** @param {string} key @param {string} label */
export const clearHtml = (key, label = CLEAR_LABEL) => `<button class="pane-btn inbox-clear" data-clear="${escapeHtml(key)}" title="${label}" aria-label="${label}">${ICONS.close}</button>`;

/**
 * A workspace after the name: its dot and its name.
 * @param {string | null | undefined} wsId
 */
function whereHtml(wsId) {
  const ws = wsId ? wsById(wsId) : null;
  return ws ? `<span class="inbox-where"><span class="ws-dot" style="background:${cssColor(ws.color)}"></span><span class="inbox-where-name">${escapeHtml(ws.name)}</span></span>` : '';
}

/**
 * Where a team row is from: the team's icon, the run's name, and who in it said it, if anyone.
 * @param {string} runName
 * @param {string} who
 */
export const teamFromHtml = (runName, who) => `${iconHtml(TEAM_ICON, "inbox-team-ic")}<span class="name">${escapeHtml(runName)}</span>${who ? `<span class="inbox-where"><span class="inbox-where-name">${escapeHtml(who)}</span></span>` : ''}`;

/**
 * Where a terminal's row is from: its badge, name and workspace; the name it had, once it's closed.
 * @param {Tab | null} tab
 * @param {string} name
 * @param {string | null | undefined} [wsId]
 */
const terminalFromHtml = (tab, name, wsId) => (tab
  ? `${tabBadgeHtml(tab)}<span class="name">${escapeHtml(tabTitle(tab))}</span>${whereHtml(tab.wsId)}`
  : `<span class="name">${escapeHtml(name)}</span>${whereHtml(wsId)}`);

/**
 * A row's first line: where it's from, and its age.
 * @param {Tab | null} tab
 * @param {string} name used when there's no terminal
 * @param {number} at
 */
export const titleLineHtml = (tab, name, at) => `<span class="inbox-title">${terminalFromHtml(tab, name)}${ageHtml(at)}</span>`;

/** @param {string} dot */
export const dotHtml = dot => `<span class="inbox-dot ${dot}"></span>`;

/** @param {string} key @param {string | undefined} fail */
export const failHtml = (key, fail) => (fail ? `<div class="inbox-fail" data-fail="${escapeHtml(key)}">${escapeHtml(fail)}</div>` : '');

/**
 * Its answer, for a note whose terminal still waits on it: Allow and Deny for a permission, else a reply box. One
 * whose terminal doesn't wait any more (its bell seen, its agent idle) gets Acknowledge, which puts it away.
 * @param {import('./inbox.js').Note} n
 * @param {Tab} tab
 * @param {RowContext} ctx
 */
function answerHtml(n, tab, ctx) {
  const key = escapeHtml(n.key);
  if (!isLive(n) || !isWaiting(tab) || tab.agent?.state === AGENT_STATE.error) {
    return `<div class="inbox-answer"><button class="btn small" data-clear="${key}" data-f="${key}:k">${ACKNOWLEDGE}</button></div>`;
  }
  const off = ctx.busy(n.key) ? ' disabled' : '';
  const body = awaitsPermission(tab)
    ? `<button class="btn small primary" data-answer="${ANSWER.approve}" data-f="${key}:a"${off}>Allow</button>`
      + (offersAllowAll(tab) || memberOffersAllowAll(tab) ? allowAllHtml('btn small', `${ALLOW_ALL_DATA} data-f="${key}:all"${off}`) : '')
      + `<button class="btn small" data-answer="${ANSWER.reject}" data-f="${key}:r"${off}>Deny</button>`
    : `<input class="field inbox-reply" placeholder="Reply" spellcheck="false" autocomplete="off" data-draft="${key}" data-f="${key}:t" value="${escapeHtml(ctx.draft(n.key))}"${off}><button class="btn small" data-answer="${ANSWER.reply}" data-f="${key}:s"${off}>Send</button>`;
  const preview = `<button class="btn small" data-preview data-f="${key}:p" title="${PREVIEW_TIP}">Preview</button>`;
  return `<div class="inbox-answer">${body}${preview}</div>${failHtml(n.key, ctx.failure(n.key))}`;
}

/** The dot for a group: waiting for the user, an error, a finish. @param {string} status */
export const statusDot = status => (status === STATUS.error ? DOT.error : status === STATUS.done ? DOT.done : DOT.ask);

/**
 * What a click on a row opens: its terminal, or once it's closed its conversation brought back (Open chat); a run's
 * finish its Summary, its other rows its page; nothing once both are gone.
 * @param {import('./inbox.js').Note} n
 * @param {Tab | null} tab
 */
export function opensHtml(n, tab) {
  const done = n.status === STATUS.done;
  if (n.team) return ` data-team-act="${done ? TEAM_SUMMARY : TEAM_OPEN}" data-team-run="${escapeHtml(n.team.run)}"`;
  if (tab) return ` data-tab="${tab.id}"`;
  return n.status !== STATUS.needs && chatOf(n) ? openChatAttr(n.key) : '';
}

/**
 * A finished or failed agent's whole reply: the chevron and, open, the reply in place of its words; and whether its
 * terminal is closed. Nothing for a team's rows or what needs the user.
 * @param {import('./inbox.js').Note} n
 * @param {Tab | null} tab
 * @param {RowContext} ctx
 */
function replyParts(n, tab, ctx) {
  if (n.team || n.status === STATUS.needs) return { side: '', below: '', open: false, closed: '', asking: false };
  const key = escapeHtml(n.key);
  const open = hasMore(n) && (ctx.replyOpen?.(n.key) ?? false);
  const side = hasMore(n) ? chevronHtml(key, open) : '';
  const reply = open ? replyHtml(key, wholeReply(n), !!tab || !!chatOf(n)) : '';
  const asking = !tab && !!ctx.restoreAsking?.(n.key);
  return { side, below: reply + (asking ? restoreAskHtml(key) : ''), open, asking, closed: n.tabId && !tab ? closedHtml() : '' };
}

/**
 * A note: what a terminal's agent or a team run said.
 * @param {import('./inbox.js').Note} n
 * @param {RowContext} ctx
 * @returns {import('./inboxgroups.js').Entry}
 */
export function noteEntry(n, ctx) {
  const tab = ctx.tabOf ? ctx.tabOf(n) : chatTabOf(n, state.tabs.values());
  const needs = n.status === STATUS.needs;
  // Bold until read: one that finished in front of the user arrives seen, so it stays bold until clicked.
  const unread = needs || !n.seen || (!!n.watched && !n.opened);
  const dot = statusDot(n.status);
  const from = n.team ? teamFromHtml(n.team.runName, n.team.who) : terminalFromHtml(tab, n.name ?? '', n.wsId);
  // Dimmed only once clicked: a finish the user saw happen, or whose terminal they went to, stays bright here.
  const dimmed = isDimmed(n);
  const seen = dimmed ? ` <span class="inbox-seen-note">${n.watched ? SEEN.watched : SEEN.opened}</span>` : '';
  const reply = replyParts(n, tab, ctx);
  const below = needs && tab ? answerHtml(n, tab, ctx) : n.team && !needs ? ctx.teamExtra(n.team) : reply.below;
  const words = reply.open ? '' : `<span class="inbox-detail">${plainWordsHtml(n.detail)}${seen}</span>`;
  const html = `<div class="inbox-row${dimmed ? ' seen' : ''}${reply.side ? ' has-expand' : ''}${reply.asking ? ' asking' : ''}" data-key="${escapeHtml(n.key)}"${tab ? ` data-pane="${tab.id}"` : ''}><button class="inbox-item${unread ? ' unread' : ''}"${opensHtml(n, tab)} data-opened="${escapeHtml(n.key)}" data-f="${escapeHtml(n.key)}:i">
      <span class="inbox-text"><span class="inbox-title">${from}${reply.closed}${ageHtml(n.at)}</span>${words}</span>
    </button>${reply.side}${needs ? '' : clearHtml(n.key)}${below}</div>`;
  return { at: n.at, html, key: n.key, status: n.status, tabId: n.tabId, dot, unread, waiting: needs };
}
