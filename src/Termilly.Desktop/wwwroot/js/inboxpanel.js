// @ts-check
// The notification center, docked on the right of the terminals (the title bar's button, Ctrl+Alt+A): tabs All, Needs
// you, Done and Errors (js/inboxtabs.js); All shows the groups by status, each folding away (js/inboxgroups.js). The
// rows are the notes of js/inbox.js (js/inboxrows.js), the agents' questions (js/questioncards.js) and what team runs
// ask (js/teaminbox.js), terminals and runs in one list. A permission is answered here (Allow, Deny), a question gets
// a reply, a run's ask its button; a click on a row goes to its terminal or run, and the panel stays. While it opens itself (js/inboxautoopen.js), a click
// outside it puts it away (js/inboxoutside.js). One column at any width, so a resize never redraws it.

import { state, persist, on, emit, getSetting, EVENTS } from './store.js';
import { allNotes, watchNotes, clear, markOpened, restoreHistory, button } from './inbox.js';
import { answerAgent, ANSWER } from './agentanswer.js';
import { answerQuestion } from './questions.js';
import { noteEntry, ALLOW_ALL_DATA } from './inboxrows.js';
import { usageEntry } from './inboxusage.js';
import { inboxRuns, RUN_OUTPUT_BUTTONS } from './inboxruns.js';
import { reportText } from './schedulereport.js';
import { systemClipboard } from './sysclipboard.js';
import { questionEntry, replyOf, toggleOpened, answerKey, noteKey, CARD_ACTION } from './questioncards.js';
import { groupsOf, groupHtml, rowsOf, historyHtml, schedulesGroupOn, schedulesOn } from './inboxgroups.js';
import { STATUS } from './inboxhistory.js';
import { ICONS } from './ui.js';
import { send } from './host.js';
import { PAGE } from './protocol.js';
import { restoreFocus } from './panes.js';
import { addPanel } from './panelplaces.js';
import { arriveAt } from './arrived.js';
import { arriveFromInbox } from './sidebarreveal.js';
import { previewWaiting } from './inboxpreview.js';
import { scheduleFit } from './terminals.js';
import { isShortcut, KEY_ID } from './keymap.js';
import { byId, targetOf, dockRight, fillDockedPanel, titleIconHtml, WORKSPACE_ID } from './dom.js';
import { SECOND_MS } from './util.js';
import { teamAskEntries, teamRowExtraHtml, teamFeedClick, keepTeamDraft, togglePlanTasks } from './teaminbox.js';
import { INBOX_TAB, shownTab, tabsHtml, tabCountsOf } from './inboxtabs.js';
import { OPEN_SETTING, AUTO_OPEN_ACTION, autoOpenButtonHtml } from './inboxautoopen.js';
import { onClickOutside } from './inboxoutside.js';
import { finishMoves, slidePanelOut, PANEL_LEAVING } from './layoutmotion.js';
import { setSetting } from './preferences.js';
import { SIDEBAR_DOCK } from './sidebardock.js';
import { inboxReplies, replyScrolls, REPLY_BUTTONS } from './inboxreplies.js';
import { chatOpener, chatTabOf } from './inboxchat.js';
import { OPEN_CHAT_DATA, RESTORE_DATA, RESTORE_CANCEL_DATA } from './inboxreply.js';
import { freshClosedTerminals, closedTerminalUsed } from './closedterminals.js';
import { reopen, resumeChat } from './palette.js';
import { LINK_HREF } from './markdown.js';

const ACTION = Object.freeze({ clearAll: 'clearAll', close: 'close' });
/** A row, its main button, a text box in it, and the list of groups. */
const ITEM = '.inbox-item';
const ROW = '.inbox-row';
const BOX = '[data-draft], [data-team-text]';
const FEED = '.inbox-feed';
/** How often the open panel is redrawn, so the ages move on. */
const REDRAW_MS = 30 * SECOND_MS;
/** Its narrowest width (app.css has its width until it's dragged). */
const MIN_WIDTH_PX = 280;
/** What each tab says when it has nothing. @type {Readonly<Record<string, string>>} */
const EMPTY = Object.freeze({ [INBOX_TAB.all]: 'No notifications.', [INBOX_TAB.needs]: 'Nothing needs you.', [INBOX_TAB.done]: 'Nothing finished yet.', [INBOX_TAB.errors]: 'No errors.' });
/** The group each single tab shows. @type {Readonly<Record<string, string>>} */
const TAB_STATUS = Object.freeze({ [INBOX_TAB.needs]: STATUS.needs, [INBOX_TAB.done]: STATUS.done, [INBOX_TAB.errors]: STATUS.error });
/** What older designs saved and nothing reads now: design B's source, design A's filter. */
const OLD_KEYS = ['source', 'filter'];
/** The groups that fold. @type {Set<string>} */
const FOLDS = new Set(Object.values(STATUS));
const KEYS_TEXT = 'Ctrl+Alt+A';
const SCHEDULE_OUTPUT_SETTING = 'notifications.scheduleOutput';
/** On, a click on a closed terminal's row brings its session back at once; off, it asks first. */
const RESTORE_ON_CLICK_SETTING = 'notifications.restoreOnClick';
/** The card parts a button opens or closes. @type {Set<string>} */
const TOGGLES = new Set([CARD_ACTION.more, CARD_ACTION.note, CARD_ACTION.details]);
/** The edge it docks on: the right one. */
const EDGE = Object.freeze({ across: false, fromStart: false });

/** What was typed in a box (by its draft key), kept across redraws. @type {Map<string, string>} */
const drafts = new Map();
/** Why an answer couldn't go, by note or question. @type {Map<string, string>} */
const failures = new Map();
/** Notes and questions whose answer is going now. @type {Set<string>} */
const answering = new Set();
/** Whether an input method is putting a word together in a box (a redraw then would lose it). */
let composing = false;

/** @type {import('./inboxrows.js').RowContext} */
const ctx = { draft: key => drafts.get(key) ?? '', failure: key => failures.get(key), busy: key => answering.has(key), teamExtra: teamRowExtraHtml,
  replyOpen: key => replies.isOpen(key), tabOf: n => chatTabOf(n, state.tabs.values()), restoreAsking: key => replies.isAsking(key) && !getSetting(RESTORE_ON_CLICK_SETTING) };

const panel = document.createElement('aside');
panel.id = 'inbox';
panel.className = 'inbox-panel';
panel.setAttribute('aria-label', 'Notification center');
panel.hidden = true;
panel.tabIndex = -1;
byId(WORKSPACE_ID).append(panel);

const runs = inboxRuns({ read: reportText, copy: text => systemClipboard().writeText(text), style: () => getSetting(SCHEDULE_OUTPUT_SETTING), changed: () => draw() });
const openChat = chatOpener({
  tabs: () => state.tabs.values(),
  closed: freshClosedTerminals,
  reopen: entry => {
    closedTerminalUsed(entry.id);
    return reopen(entry);
  },
  resume: resumeChat,
  arrive: arriveAt,
});
on(EVENTS.openChat, (/** @type {import('./inboxhistory.js').HistoryRow} */ n) => openChat(n));
const replies = inboxReplies({
  note: key => allNotes().notes.find(n => n.key === key), copy: text => systemClipboard().writeText(text), openChat: n => openChat(n, arriveFromInbox), changed: () => draw(),
  askFirst: n => !getSetting(RESTORE_ON_CLICK_SETTING) && !chatTabOf(n, state.tabs.values()),
});

/** Every entry, newest first: the terminals', the runs', the schedules' and the agents' questions alike. */
function entries() {
  const { notes, scheduleNotes, questions } = allNotes();
  return [...notes.map(n => noteEntry(n, ctx)), ...runs.entries(scheduleNotes.filter(n => !n.usage)), ...scheduleNotes.filter(n => n.usage).map(usageEntry), ...questions.map(q => questionEntry(q, ctx)), ...teamAskEntries()]
    .sort((a, b) => b.at - a.at);
}

/** What has the focus in the panel (a row, a button, a box and its caret), to give it back after a redraw. */
function focusNow() {
  const el = /** @type {HTMLElement | null} */ (document.activeElement);
  if (!el || !panel.contains(el) || !el.dataset.f) return null;
  const input = el instanceof HTMLInputElement ? el : null;
  return { f: el.dataset.f, start: input?.selectionStart ?? null, end: input?.selectionEnd ?? null };
}

/** @param {ReturnType<typeof focusNow>} was */
function giveFocusBack(was) {
  if (!was) return;
  const el = /** @type {HTMLElement | null} */ ([...panel.querySelectorAll('[data-f]')].find(x => /** @type {HTMLElement} */ (x).dataset.f === was.f) ?? null);
  // What had the keys went (its group cleared): the first row has them, or the panel, so they stay in it.
  if (!el || /** @type {HTMLButtonElement} */ (el).disabled) return /** @type {HTMLElement} */ (panel.querySelector(ITEM) ?? panel).focus();
  el.focus();
  if (el instanceof HTMLInputElement && was.start !== null) el.setSelectionRange(was.start, was.end);
}

/** Drafts, errors and folds of entries that are gone go with them. @param {ReturnType<typeof entries>} all */
function forgetGone(all) {
  runs.keep(allNotes().scheduleNotes);
  const kept = new Set(all.map(e => e.key));
  replies.keep(kept);
  for (const key of failures.keys()) if (!kept.has(key)) failures.delete(key);
  for (const key of drafts.keys()) if (![...kept].some(k => key === k || key === answerKey(k) || key === noteKey(k))) drafts.delete(key);
  // A group that emptied isn't folded any more: its next notification shows.
  const live = new Set(groupsOf(all).map(g => g.status));
  const folded = state.inbox.folded ?? [];
  if (folded.every(g => live.has(g))) return;
  state.inbox.folded = folded.filter(g => live.has(g));
  persist();
}

/**
 * What a tab shows: All its groups, Needs you its rows, Done and Errors theirs by day, then their schedule runs in the
 * Schedules group, folded as on All.
 * @param {string} tab
 * @param {ReturnType<typeof entries>} all
 */
function feedHtml(tab, all) {
  const empty = `<div class="inbox-empty">${EMPTY[tab]}</div>`;
  const folded = new Set(state.inbox.folded ?? []);
  if (tab === INBOX_TAB.all) return groupsOf(all).map(g => groupHtml(g, folded.has(g.status))).join('') || empty;
  const status = TAB_STATUS[tab];
  const rows = rowsOf(all, status);
  if (status === STATUS.needs) return rows.map(r => r.html).join('') || empty;
  const runs = schedulesGroupOn(all, status);
  const html = (rows.length ? historyHtml(status, rows, Date.now()) : '') + (runs ? groupHtml(runs, folded.has(runs.status)) : '');
  return html || empty;
}

function draw() {
  if (panel.hidden || composing) return;
  const all = entries();
  forgetGone(all);
  const was = focusNow();
  const scroll = /** @type {HTMLElement | null} */ (panel.querySelector(FEED))?.scrollTop ?? 0;
  const scrollReplies = replyScrolls(panel);
  const tab = shownTab(state.inbox.tab);
  fillDockedPanel(panel, `
    <div class="files-head">
      ${titleIconHtml(button)}
      <span class="files-title">Notifications <span class="files-ws">${all.length}</span></span>
      <span class="files-tools">
        ${autoOpenButtonHtml(Boolean(getSetting(OPEN_SETTING)), ICONS.sidePanelOpen)}
        <button class="pane-btn" data-inbox="${ACTION.clearAll}" data-f="${ACTION.clearAll}" title="Clear all"${all.some(e => !e.waiting) ? '' : ' disabled'}>${ICONS.trash}</button>
        <button class="pane-btn" data-inbox="${ACTION.close}" data-f="${ACTION.close}" title="Close (${KEYS_TEXT})">${ICONS.closeWindow}</button>
      </span>
    </div>
    ${tabsHtml(tab, tabCountsOf(all))}
    <div class="inbox-feed">${feedHtml(tab, all)}</div>`);
  /** @type {HTMLElement} */ (panel.querySelector(FEED)).scrollTop = scroll;
  scrollReplies();
  giveFocusBack(was);
}

/** @param {boolean} open */
function setOpen(open) {
  callOffHide();
  const wasLeaving = panel.classList.contains(PANEL_LEAVING);
  if (wasLeaving) finishMoves();
  panel.hidden = !open;
  button.classList.toggle('open', open);
  if (state.inbox.open !== open) {
    state.inbox.open = open;
    persist();
  }
  draw();
  for (const fn of openWatchers) fn();
  // Never off the screen, its size didn't change to tell the terminals.
  if (open && wasLeaving) redock();
}

/** Slides it out after a click elsewhere, which has the keys; they're only given back when they were still in it. */
function hideAfterClick() {
  if (panel.hidden) return;
  // Clicked in another window, that one has them, though this page still says who had them here.
  const hadKeys = document.hasFocus() && panel.contains(document.activeElement);
  setOpen(false);
  slidePanelOut(panel, EDGE, redock);
  if (hadKeys) restoreFocus();
}
const callOffHide = onClickOutside(panel, { wanted: () => !panel.hidden && Boolean(getSetting(OPEN_SETTING)), hide: hideAfterClick });

/** Who wants to know when the center opens or closes (js/inboxalert.js). @type {Set<() => void>} */
const openWatchers = new Set();
/** @param {() => void} fn */
export const watchInboxOpen = fn => openWatchers.add(fn);
/** Whether the notification center is open. */
export const inboxShown = () => !panel.hidden;

/** Opens or closes the notification center; opened, the newest entry has the keys. */
export function toggleInbox() {
  setOpen(panel.hidden === true);
  if (panel.hidden) return restoreFocus();
  /** @type {HTMLElement | null} */ (panel.querySelector(ITEM))?.focus();
}

/**
 * The panel as it was left when Termilly closed: open or not, its width, its tab and what's kept (main.js, once the
 * saved state is in).
 */
export function initInbox() {
  for (const key of OLD_KEYS) Reflect.deleteProperty(state.inbox, key);
  state.inbox.tab = shownTab(state.inbox.tab);
  // Folds from By workspace are workspaces: only the groups by status fold now.
  state.inbox.folded = (state.inbox.folded ?? []).filter(g => FOLDS.has(g));
  restoreHistory();
  if (state.inbox.width) panel.style.width = `${state.inbox.width}px`;
  if (state.inbox.open) setOpen(true);
}

/** @param {string} tab */
function pickTab(tab) {
  state.inbox.tab = shownTab(tab);
  persist();
  draw();
}

/** @param {string} group */
function fold(group) {
  const folded = new Set(state.inbox.folded ?? []);
  if (!folded.delete(group)) folded.add(group);
  state.inbox.folded = [...folded];
  persist();
  draw();
}

/**
 * A group's Clear: the rows it shows, but not what still waits on the user (as Clear all leaves them). On Done and
 * Errors the Schedules group shows only the runs that worked or failed.
 * @param {string} status
 */
function clearGroup(status) {
  const all = entries();
  const tab = shownTab(state.inbox.tab);
  const shown = status === STATUS.schedule && tab !== INBOX_TAB.all ? schedulesOn(all, TAB_STATUS[tab]) : rowsOf(all, status);
  clear(shown.filter(e => !e.waiting).map(e => e.key));
}

/**
 * Sends an answer, one at a time per entry (a second click or Enter while one goes would send it twice); why it
 * couldn't go shows under it.
 * @param {string} key
 * @param {() => unknown} go
 * @param {string[]} sentDrafts the boxes it empties once it went
 */
async function sendAnswer(key, go, sentDrafts) {
  if (answering.has(key)) return;
  failures.delete(key);
  answering.add(key);
  draw();
  try {
    await go();
    for (const d of sentDrafts) drafts.delete(d);
  } catch (e) {
    failures.set(key, /** @type {Error} */ (e).message);
  } finally {
    answering.delete(key);
  }
  draw();
}

/**
 * Types an answer into a note's terminal.
 * @param {HTMLElement} row
 * @param {string} choice
 */
function answer(row, choice) {
  const key = /** @type {string} */ (row.dataset.key);
  // Answered here, it goes at once: a reply to a bell leaves its agent idle, which alone would keep the row.
  void sendAnswer(key, async () => {
    await answerAgent({ pane: row.dataset.pane, choice, text: drafts.get(key) });
    clear(key);
  }, [key]);
}

/**
 * "Allow all from now on" on a note: its terminal allows everything, which answers the prompt Yes now.
 * @param {HTMLElement} row
 */
function allowAll(row) {
  const tab = state.tabs.get(row.dataset.pane ?? '');
  if (!tab) return;
  emit(EVENTS.allowAll, tab);
  // A member's asks first and may be cancelled: its row goes once the run's flag answers the prompt.
  if (!tab.team) clear(/** @type {string} */ (row.dataset.key));
}

/**
 * A card's button: an answer to the agent's question, or a part of the card opened or closed.
 * @param {HTMLElement} el
 */
function cardAction(el) {
  const id = /** @type {string} */ (el.dataset.question);
  const action = /** @type {string} */ (el.dataset.q);
  if (TOGGLES.has(action)) {
    toggleOpened(id, action);
    return draw();
  }
  if (action === CARD_ACTION.link) return send(PAGE.openUrl, { url: el.dataset.value ?? '' });
  const reply = replyOf(action, el.dataset.value ?? '', ctx, id);
  if (reply) void sendAnswer(id, () => answerQuestion(id, reply), [answerKey(id), noteKey(id)]);
}

/**
 * The note's own words, not the row's: those have lost their Markdown marks and links.
 * @param {HTMLElement} row
 */
function preview(row) {
  const tab = state.tabs.get(row.dataset.pane ?? '');
  if (tab) previewWaiting(tab, allNotes().notes.find(n => n.key === row.dataset.key)?.detail ?? '');
}

/** @param {string} plan */
function foldPlan(plan) {
  togglePlanTasks(plan);
  draw();
}

/** What a row's news is about, for the chat it opens. @param {HTMLElement | null} row @returns {import('./newsplace.js').NewsAbout} */
function aboutOf(row) {
  const note = /** @type {{ child?: string } | undefined} */ (allNotes().notes.find(n => n.key === row?.dataset.key));
  return { question: row?.dataset.question, child: note?.child };
}

/** @param {HTMLElement} el */
function onAction(el) {
  const row = /** @type {HTMLElement | null} */ (el.closest(ROW));
  if (runs.click(el)) return;
  if (replies.click(el)) {
    if (el.dataset.opened) markOpened(el.dataset.opened);
    return;
  }
  const link = el.getAttribute(LINK_HREF);
  if (link) return send(PAGE.openUrl, { url: link });
  if (el.dataset.q) cardAction(el);
  else if (el.dataset.answer && row) answer(row, el.dataset.answer);
  else if (el.dataset.allowAll !== undefined && row) allowAll(row);
  else if (el.dataset.preview !== undefined && row) preview(row);
  else if (el.dataset.clear) clear(el.dataset.clear);
  else if (el.dataset.fold) fold(el.dataset.fold);
  else if (el.dataset.planTasks) foldPlan(el.dataset.planTasks);
  else if (el.dataset.clearGroup) clearGroup(el.dataset.clearGroup);
  else if (el.dataset.inbox === ACTION.clearAll) clear(null);
  else if (el.dataset.inbox === ACTION.close) toggleInbox();
  else if (el.dataset.inbox === AUTO_OPEN_ACTION) setSetting(OPEN_SETTING, !getSetting(OPEN_SETTING));
  else if (el.dataset.usage !== undefined) emit(EVENTS.openUsage);
  else if (el.dataset.run) emit(EVENTS.openSchedules, { runId: el.dataset.run });
  else if (el.dataset.tab) {
    const tab = state.tabs.get(el.dataset.tab);
    if (tab) arriveFromInbox(tab, aboutOf(row));
  }
  // Opened: a finish or an error is seen now, an update read.
  if (el.dataset.opened) markOpened(el.dataset.opened);
}

/** What a click may do with the restore question open without folding it: answer it, or ask on another row. */
const KEEPS_QUESTION = `[${OPEN_CHAT_DATA}], [${RESTORE_DATA}]`;

/** Folds the restore question (Cancel, Esc, a click elsewhere), keeping the keys on its row; false when none was open. */
function foldQuestion() {
  const key = /** @type {HTMLElement | null} */ (panel.querySelector(`${ROW}.asking`))?.dataset.key;
  if (!replies.stopAsking()) return false;
  const item = /** @type {HTMLElement[]} */ ([...panel.querySelectorAll(ITEM)]).find(x => x.dataset.f === `${key}:i`);
  if (item && panel.contains(document.activeElement)) item.focus();
  return true;
}

panel.addEventListener('click', e => {
  if (targetOf(e).closest(`[${RESTORE_CANCEL_DATA}]`)) return void foldQuestion();
  if (!targetOf(e).closest(KEEPS_QUESTION)) foldQuestion();
  const tabButton = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-inbox-tab]'));
  if (tabButton) return pickTab(tabButton.dataset.inboxTab ?? '');
  const teamButton = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-team-act]'));
  if (teamButton) {
    if (teamButton.dataset.opened) markOpened(teamButton.dataset.opened);
    return teamFeedClick(teamButton);
  }
  const el = /** @type {HTMLElement | null} */ (targetOf(e).closest(`[data-q], [data-answer], [${ALLOW_ALL_DATA}], [data-preview], [data-clear], [data-fold], [data-plan-tasks], [data-clear-group], [data-inbox], [data-run], [data-usage], [data-tab], [data-opened], [${LINK_HREF}], ${RUN_OUTPUT_BUTTONS}, ${REPLY_BUTTONS}`));
  if (el) onAction(el);
});
panel.addEventListener('compositionstart', () => { composing = true; });
panel.addEventListener('compositionend', () => {
  composing = false;
  draw();
});
panel.addEventListener('input', e => {
  const box = targetOf(e);
  if (box instanceof HTMLInputElement && box.dataset.draft) drafts.set(box.dataset.draft, box.value);
  if (box instanceof HTMLInputElement) keepTeamDraft(box);
});

/**
 * Up and Down go from row to row.
 * @param {KeyboardEvent} e
 */
function moveFocus(e) {
  const items = /** @type {HTMLElement[]} */ ([...panel.querySelectorAll(ITEM)]);
  const step = e.key === 'ArrowDown' ? 1 : -1;
  items[(items.indexOf(/** @type {HTMLElement} */ (document.activeElement)) + step + items.length) % items.length]?.focus();
}

/**
 * Enter in a box sends it: a note's reply, or a card's answer (its note box sends with its recommended or only button
 * only when the card has one to send).
 * @param {HTMLElement} box
 */
function enterIn(box) {
  const row = /** @type {HTMLElement} */ (box.closest(ROW));
  if (!row.dataset.question) return answer(row, ANSWER.reply);
  const sendButton = /** @type {HTMLElement | null} */ (row.querySelector(`[data-q="${CARD_ACTION.send}"]`));
  if (sendButton && box.dataset.draft === answerKey(row.dataset.question)) cardAction(sendButton);
}

panel.addEventListener('keydown', e => {
  const plain = !e.ctrlKey && !e.shiftKey && !e.altKey;
  const inBox = targetOf(e).matches(BOX);
  if (e.key === 'Escape' && plain) {
    if (!foldQuestion()) restoreFocus();
  }
  else if (e.isComposing) return; // an input method's own Enter picks its word
  else if (e.key === 'Enter' && plain && inBox) enterIn(targetOf(e));
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !inBox) moveFocus(e);
  else if (isShortcut(e, KEY_ID.inbox)) toggleInbox();
  else return;
  e.preventDefault();
  e.stopPropagation();
});

button.addEventListener('click', () => toggleInbox());
watchNotes(draw);
on(EVENTS.teams, () => draw());
on(EVENTS.settings, () => draw());

// A question's desktop notification or Minimal's peek was clicked (js/questions.js, js/inboxalert.js): the panel opens
// on All with its group unfolded, scrolled to it. A run's page asks for what waits on you (js/teamrun.js): Needs you.
on(EVENTS.openInbox, ({ question, teams = false } = {}) => {
  const asked = question ? entries().find(e => e.key === question) : null;
  state.inbox.tab = teams && !asked ? INBOX_TAB.needs : INBOX_TAB.all;
  if (asked) state.inbox.folded = (state.inbox.folded ?? []).filter(g => g !== asked.status);
  setOpen(true);
  if (asked) [...panel.querySelectorAll(`${ROW}[data-key]`)].find(r => /** @type {HTMLElement} */ (r).dataset.key === asked.key)?.scrollIntoView({ block: 'nearest' });
});
addPanel({ el: panel, focusFirst: () => /** @type {HTMLElement | null} */ (panel.querySelector(ITEM) ?? panel.querySelector('[data-inbox-tab]'))?.focus() });
const redock = dockRight(panel, {
  dockVar: SIDEBAR_DOCK.inbox, minWidth: MIN_WIDTH_PX,
  resized: scheduleFit,
  dragged: width => { state.inbox.width = width; persist(); },
});
// Ages move on while the panel is open (not while something is typed: a redraw keeps it, but there's no need).
setInterval(() => { if (!panel.hidden && !document.activeElement?.matches(BOX)) draw(); }, REDRAW_MS);
