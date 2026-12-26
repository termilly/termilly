// @ts-check
// Tells the user something came in while the notification center is closed. Normal layout: its title bar button
// flashes once, as a pane does when a notification takes the user to it (js/arrived.js). Minimal: a tab on the right
// edge of the terminals has a dot per notification, coloured by kind; one that needs the user or failed, or a team's
// finished work (js/inboxballoon.js), peeks out of it for a few seconds. A click on the tab opens the center, on the
// peek opens it at that notification. Only what needs the user or failed alerts. With the center's own switch on
// (js/inboxautoopen.js), anything new, finished work too, opens the center instead, leaving the keys where the user types.

import { state, on, emit, wsById, tabTitle, getSetting, EVENTS } from './store.js';
import { allNotes, watchNotes, teamAsks, questionUnread, button } from './inbox.js';
import { heldWork } from './worktreeasks.js';
import { statusDot } from './inboxrows.js';
import { questionDot } from './questioncards.js';
import { STATUS } from './inboxhistory.js';
import { whoOf, teamAskKey, askRowKey } from './teamevents.js';
import { nameOf } from './teamviews.js';
import { DOT } from './inboxgroups.js';
import { ALERTS, balloons, finishedAt, finishedBalloon } from './inboxballoon.js';
import { runById } from './teamstate.js';
import { toggleInbox, watchInboxOpen, inboxShown } from './inboxpanel.js';
import { flash } from './arrived.js';
import { OPEN_SETTING } from './inboxautoopen.js';
import { isMinimal } from './panebar.js';
import { byId, HOVER, WORKSPACE_ID } from './dom.js';
import { escapeHtml, tabBadgeHtml, cssColor, ICONS } from './ui.js';
import { SECOND_MS } from './util.js';

/**
 * A notification as the alert shows it: its key in the center, its dot, its terminal (or a name of its own), what it
 * says and when, and when a team's finished work was (null for the rest). taken: its time is when Termilly took it, not
 * when it happened (a run's accepted task, js/teamevents.js).
 * @typedef {{ key: string, dot: string, tabId: string | null, name: string, text: string, at: number, finishedAt: number | null, taken?: boolean }} Item
 */

/** How long a peek shows (longer while the mouse is on it). */
const PEEK_MS = 5 * SECOND_MS;
/** How long the button's pulses last (inbox.css): a little over their animation. */
const BUTTON_FLASH_MS = 1300;
/** The most dots the tab shows; its count says the rest. */
const MAX_DOTS = 8;
const AGENT_NAME = 'An agent';
const TAB_TITLE = 'Notification center (Ctrl+Alt+A)';

const edge = document.createElement('div');
edge.className = 'inbox-edge';
edge.hidden = true;
edge.innerHTML = `<div class="inbox-peek" role="button" tabindex="0" aria-live="polite" hidden></div><button class="inbox-edge-tab"></button>`;
byId(WORKSPACE_ID).append(edge);
const peekEl = /** @type {HTMLElement} */ (edge.querySelector('.inbox-peek'));
const tabEl = /** @type {HTMLElement} */ (edge.querySelector('.inbox-edge-tab'));

/**
 * Every notification still news (what needs the user, what's unread), newest first; with everything, the ones already
 * seen as well (a terminal that finished in front of the user lands in the center seen).
 * @param {boolean} [everything]
 * @returns {Item[]}
 */
function items(everything = false) {
  const { notes, scheduleNotes, questions } = allNotes(everything);
  return [
    ...notes.filter(n => everything || n.status === STATUS.needs || !n.seen).map(n => ({ key: n.key, dot: statusDot(n.status), tabId: n.tabId,
      name: n.team ? [n.team.runName, n.team.who].filter(Boolean).join(' · ') : n.name ?? '', text: n.detail, at: n.at,
      finishedAt: n.team ? finishedAt(n, runById(n.team.run)) : null, taken: !n.tabId && !!n.team && !n.team.item })),
    ...scheduleNotes.filter(n => everything || !n.opened).map(n => ({ key: n.id, dot: n.failed ? DOT.error : n.usage ? DOT.info : DOT.schedule, tabId: null, name: n.title, text: n.detail, at: n.at, finishedAt: null })),
    ...questions.filter(q => everything || questionUnread(q)).map(q => ({ key: q.id, dot: questionDot(q), tabId: q.tabId, name: AGENT_NAME, text: q.title, at: q.at, finishedAt: null })),
    ...teamAsks().map(({ run, item }) => ({ key: teamAskKey(run.id, item.id), dot: DOT.ask, tabId: null, name: `${run.name} · ${whoOf(run, item, nameOf)}`,
      text: item.text, at: Date.parse(item.at) || 0, finishedAt: null })),
  ].sort((a, b) => b.at - a.at);
}

/** The keys already seen, so only new ones alert. */
/** Only what comes in from now alerts: rows restored from before (saved errors, a run's past) don't. */
const startedAt = Date.now();
let known = new Set(items().map(i => i.key));
/** The keys of everything in the center, seen or not: the switch opens it for whatever lands there. */
let landed = new Set(items(true).map(i => i.key));
/** The notification peeking now, and when its peek goes. */
let peeking = /** @type {Item | null} */ (null);
let peekTimer = 0;
/** Notices held back until their run's new state brings the row, by its key: only then is the balloon's one known. @type {Map<string, () => void>} */
const held = new Map();

/** Whether the tab shows: Minimal, the center closed, and something in it. */
const edgeWanted = () => isMinimal() && !inboxShown() && items().length > 0;

/** @param {Item} item */
function peekHtml(item) {
  const tab = item.tabId ? state.tabs.get(item.tabId) : null;
  const ws = tab ? wsById(tab.wsId) : null;
  const from = tab
    ? `${tabBadgeHtml(tab)}<span class="name">${escapeHtml(tabTitle(tab))}</span>${ws ? `<span class="inbox-peek-ws"><span class="ws-dot" style="background:${cssColor(ws.color)}"></span>${escapeHtml(ws.name)}</span>` : ''}`
    : `<span class="name">${escapeHtml(item.name)}</span>`;
  return `<span class="inbox-dot ${item.dot}"></span><span class="inbox-peek-text"><span class="inbox-peek-from">${from}</span><span class="inbox-peek-says">${escapeHtml(item.text)}</span></span>`;
}

/** Draws the tab's dots and count, and hides the tab (and its peek) when it isn't wanted. */
function drawEdge() {
  const all = items();
  edge.hidden = !edgeWanted();
  if (edge.hidden) return hidePeek();
  const dots = all.slice(0, MAX_DOTS).map(i => `<span class="inbox-dot ${i.dot}"></span>`).join('');
  tabEl.innerHTML = `${ICONS.chevronLeft}${dots}<span class="inbox-edge-count">${all.length}</span>`;
  const label = `${TAB_TITLE}: ${all.length} notification${all.length === 1 ? '' : 's'}`;
  tabEl.title = label;
  tabEl.setAttribute('aria-label', label);
  // Answered (on a phone, say) or cleared: it doesn't wait any more.
  const now = peeking ? all.find(i => i.key === peeking?.key) : null;
  if (peeking && !(now && balloons(now))) hidePeek();
}

/** @param {Item} item */
function showPeek(item) {
  peeking = item;
  peekEl.innerHTML = peekHtml(item);
  peekEl.hidden = false;
  // A new one under the mouse stays until the mouse leaves, as the one before it did.
  if (peekEl.matches(HOVER)) clearTimeout(peekTimer);
  else startPeekTimer();
}

function startPeekTimer() {
  clearTimeout(peekTimer);
  peekTimer = window.setTimeout(hidePeek, PEEK_MS);
}

function hidePeek() {
  clearTimeout(peekTimer);
  peeking = null;
  peekEl.hidden = true;
}

/**
 * Something new that needs the user or failed came in while the center is closed.
 * @param {Item} item
 */
function alertOf(item) {
  if (isMinimal()) showPeek(item);
  else flash(button, BUTTON_FLASH_MS);
}

/**
 * @param {Item[]} fresh what just came in that's news, with the center closed, newest first
 * @param {Item[]} arrived all that just came in, news or already seen, newest first
 */
function announce(fresh, arrived) {
  const alert = fresh.find(i => ALERTS.has(i.dot) && i.at >= startedAt);
  // The switch is "show it whenever something lands": what needs the user first, else the newest of the rest. A row
  // whose time is only when it was taken counts by when its work finished: a task you accepted, or one from before
  // the start, doesn't open it.
  const happenedNow = (/** @type {Item} */ i) => (i.taken ? i.finishedAt !== null && i.finishedAt >= startedAt : i.at >= startedAt);
  const opens = getSetting(OPEN_SETTING) ? alert ?? arrived.find(happenedNow) : null;
  if (opens) return emit(EVENTS.openInbox, { question: opens.key });
  if (alert) return alertOf(alert);
  // Without the switch, finished work never flashes the button or opens the center.
  const finished = isMinimal() ? finishedBalloon(fresh, peeking, startedAt) : null;
  if (finished) showPeek(finished);
}

/**
 * Gives a run's new ask's notice unless its balloon says it. The host tells of the ask before the run's new state, so
 * where a balloon may come, the notice waits for that state.
 * @param {string} run
 * @param {{ id: string, kind: string, at: string }} ask
 * @param {() => void} notice
 */
export function noticeUnlessBalloon(run, ask, notice) {
  // None for one from before the start (passed to you only now); with the center's switch on, anything new opens the
  // center instead.
  const mayBalloon = isMinimal() && !inboxShown() && Date.parse(ask.at) >= startedAt && !getSetting(OPEN_SETTING);
  if (mayBalloon) held.set(askRowKey(run, ask), notice);
  else notice();
}

/**
 * The rows held notices wait for have come: each is given, unless the balloon shows it.
 * @param {boolean} onScreen the center was open already, showing them all
 */
function giveHeld(onScreen) {
  for (const [key, notice] of held) {
    if (!known.has(key)) continue;
    held.delete(key);
    if (peeking?.key !== key && !onScreen) notice();
  }
}

/**
 * Shows the balloon of something still waiting once more, as nobody answered it. The button doesn't flash and the center
 * doesn't open for it.
 * @param {string} key
 */
export function balloonAgain(key) {
  if (!isMinimal() || inboxShown()) return;
  const item = items().find(i => i.key === key);
  if (item) showPeek(item);
}

watchNotes(() => {
  const all = items();
  const fresh = all.filter(i => !known.has(i.key));
  const hidden = heldWork();
  known = new Set([...all.map(i => i.key), ...hidden.filter(k => known.has(k))]);
  const everything = items(true);
  const arrived = everything.filter(i => !landed.has(i.key));
  landed = new Set([...everything.map(i => i.key), ...hidden.filter(k => landed.has(k))]);
  drawEdge();
  // Asked first: what comes in may itself open the center.
  const onScreen = inboxShown();
  if (!onScreen) announce(fresh, arrived);
  giveHeld(onScreen);
});
watchInboxOpen(drawEdge);
on(EVENTS.settings, drawEdge);

tabEl.addEventListener('click', () => toggleInbox());
function openPeeked() {
  const key = peeking?.key;
  hidePeek();
  emit(EVENTS.openInbox, { question: key });
}
peekEl.addEventListener('click', openPeeked);
peekEl.addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  openPeeked();
});
// Kept while the mouse is on it, so it can be read.
peekEl.addEventListener('mouseenter', () => clearTimeout(peekTimer));
peekEl.addEventListener('mouseleave', startPeekTimer);
