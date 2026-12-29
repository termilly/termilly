// @ts-check
// The notification center's notes, a row per event (js/inboxhistory.js): what needs the user (an agent waiting, its
// bell), what failed and what finished, from terminals and team runs (js/teamevents.js), and what schedules said.
// A Needs you row goes once it's answered, wherever (js/inboxanswered.js), or acknowledged; a click only opens it.
// An agent's work in a worktree that waits for a place is a Needs you row too (js/worktreeasks.js), in place of its finish.
// Done and Errors rows are kept, seen or not, and saved, until the user clears them. The bell counts Needs you. One key
// (Ctrl+Shift+J) goes to the next terminal that still needs the user. The sidebar that shows them is js/inboxpanel.js.

import { HOST, PAGE } from './protocol.js';
import { onHost, send } from './host.js';
import { state, on, emit, persist, tabTitle, getSetting, EVENTS } from './store.js';
import { countText } from './ui.js';
import { setCountCircle } from './countcircles.js';
import { focusedTab } from './panes.js';
import { arriveAt } from './arrived.js';
import { AGENT_STATE, TEAM_INBOX } from './constants.js';
import { byId, find, TOOL_COUNT } from './dom.js';
import { allQuestions, clearQuestions, watchQuestions, waitingQuestions, QUESTION_STATUS } from './questions.js';
import { asksPermission, noteKey, withoutAnswered } from './inboxanswered.js';
import { STATUS, statusOf, addRow, seenWhere, openedWhere, keepCleared, savedRows, withRepliesKept } from './inboxhistory.js';
import { teamEvents, isHistoryAsk } from './teamevents.js';
import { liveRuns, needsYou, runById, goalAsk, teams } from './teamstate.js';
import { nameOf } from './teamviews.js';
import { focusSkips, staysOut } from './inboxskip.js';
import { inEachDocument } from './windows.js';
import { inFocus } from './focusnow.js';
import { workNotes, acknowledgeWork } from './worktreeasks.js';
import { closedAgentSessionOf } from './agentsession.js';

/**
 * A terminal that needs the user now, and how urgent it is (rank(): lower first).
 * @typedef {{ tab: Tab, rank: number | null }} InboxEntry
 */
/** An entry in the notification center: one event, as it was then. @typedef {import('./inboxhistory.js').HistoryRow} Note */
/**
 * What schedules said (js/schedules.js): a run needs no terminal, so these have none. A click opens its report and
 * marks it opened (read). A limit's news (js/limitalerts.js) is one too, with usage: a click opens the Usage window.
 * @typedef {{ id: string, title: string, detail: string, failed: boolean, at: number, ran?: boolean, opened?: boolean, usage?: boolean }} ScheduleNote
 */

/** What needs the user from terminals, newest first: kept in memory, as the agents say it again after a restart. @type {Note[]} */
let asks = [];
/** Work in agents' worktrees that waits for a place. @type {import('./worktreeasks.js').WorkNote[]} */
let work = [];
/** Done and Errors, newest first: saved. @type {Note[]} */
let history = [];
/** @type {ScheduleNote[]} */
let scheduleNotes = [];
/** How many of them are kept. */
const MAX_SCHEDULE_NOTES = 30;
/** Notes the user cleared (their keys): a terminal or a run that still says the same isn't taken in again. */
let cleared = new Set();
/** Updates from agents (js/questions.js) the user has opened: Done counts the others. @type {Set<string>} */
const openedQuestions = new Set();
/** Who redraws when the notes change (the sidebar). @type {Set<() => void>} */
const watchers = new Set();
/** Set while the first teams come in after an update from before the history: what runs did then isn't news. */
let quietTeams = false;
/** Whether the saved history is in (restoreHistory): until then nothing is saved, so it isn't written over. */
let restored = false;

/** When a terminal's news comes in (Settings › Notifications). */
const WHEN_SETTING = 'notifications.centerWhen';
const skipped = focusSkips();
/** How long the focus may take from one of Termilly's windows to another: until then none of them has it. */
const FOCUS_MOVES_MS = 150;

/** The count the taskbar button shows (0: none). */
let badge = 0;

/**
 * Keeps the taskbar button's count in step with the inbox.
 * @param {number} count
 */
export function updateBadge(count) {
  if (count === badge) return;
  badge = count;
  send(PAGE.badge, { count });
}

/** The title bar's button: its count, and the sidebar's toggle (js/inboxpanel.js). */
export const button = byId('inbox-button');
const count = find(button, TOOL_COUNT);

/**
 * How urgent an agent's state is (lower first); null when it isn't something to go to next.
 * @param {Tab} tab
 */
function rank(tab) {
  const a = tab.agent;
  if (!a) return null;
  if (a.state === AGENT_STATE.needsInput || a.state === AGENT_STATE.attention) return 0;
  if (a.state === AGENT_STATE.error) return 1;
  // A team member's finished turn is its team's business (Termilly passes it on), not news for you.
  if (a.state === AGENT_STATE.done && a.unread && !tab.team) return 2;
  if (work.some(n => n.tabId === tab.id)) return 2;
  return null;
}

/**
 * Terminals that need the user, most urgent first and, within that, waiting longest first.
 * @returns {InboxEntry[]}
 */
export function inboxEntries() {
  // The filter leaves only entries with a rank, and those are terminals with an agent.
  return [...state.tabs.values()]
    .map(tab => ({ tab, rank: rank(tab) }))
    .filter(e => e.rank !== null)
    .sort((x, y) => /** @type {number} */ (x.rank) - /** @type {number} */ (y.rank)
      || (/** @type {AgentInfo} */ (x.tab.agent).at ?? 0) - (/** @type {AgentInfo} */ (y.tab.agent).at ?? 0));
}

/**
 * Whether a note is what its terminal says now: an answer typed for it reaches the agent.
 * @param {Note} n
 */
export function isLive(n) {
  const tab = n.tabId ? state.tabs.get(n.tabId) : null;
  return !!tab && statusOf(tab.agent?.state, !!tab.team) !== null && noteKey(tab) === n.key;
}

/** The history without the finishes whose work waits for a place: that row says it, until it's answered. */
function shownHistory() {
  const waiting = new Set(work.map(n => n.turn));
  return waiting.size ? history.filter(n => !waiting.has(n.key)) : history;
}

/** The terminals' notes, newest first: what needs the user, then the history. */
const terminalNotes = () => [...asks, ...work, ...shownHistory()].filter(n => n.tabId !== null);

/**
 * The notification center for the phones (js/phone.js): each note's terminal, what it said, when, and whether it's
 * still news. Only what needs the user and what's unread: the phone counts them, and the history is kept here.
 */
export const notesForPhone = () => terminalNotes().filter(n => hasTerminal(n) && (n.status === STATUS.needs || !n.seen))
  .map(n => ({ id: /** @type {string} */ (n.tabId), key: n.key, state: n.state ?? '', detail: n.detail, at: n.at, live: isLive(n) || work.some(w => w.key === n.key) }));

/**
 * The notes now: the terminals' and the runs', the schedules' and the agents' questions (js/questions.js).
 * @param {boolean} [everything] with the finishes a row of waiting work stands in for
 */
export const allNotes = (everything = false) => ({ notes: [...asks.filter(hasTerminal), ...work.filter(hasTerminal), ...(everything ? history : shownHistory())], scheduleNotes, questions: allQuestions() });

/**
 * Whether a note's terminal is still there. One closing is gone from the terminals a moment before its asks are
 * dropped (EVENTS.tabClosed), and something drawn in between must not show an answer with nothing behind it.
 * @param {Note} n
 */
const hasTerminal = n => !!n.tabId && state.tabs.has(n.tabId);

/** The run's asks that wait on the user under Needs you (the others are history: js/teamevents.js). */
export const teamAsks = () => needsYou().filter(({ item }) => !isHistoryAsk(item.kind));

/** Whether an agent's question or update is still news: waiting, or an update not opened yet. @param {import('./questions.js').Question} q */
export const questionUnread = q => q.status === QUESTION_STATUS.waiting || (q.status === QUESTION_STATUS.delivered && !openedQuestions.has(q.id));

/** What needs the user: the bell's count and the Needs you tab's. */
export const needsCount = () => asks.filter(hasTerminal).length + work.filter(hasTerminal).length + waitingQuestions().length + teamAsks().length;

/**
 * Redraws `fn` whenever the notes change.
 * @param {() => void} fn
 */
export const watchNotes = fn => watchers.add(fn);

/**
 * A schedule's run, for the notification center.
 * @param {ScheduleNote} note
 */
export function addScheduleNote(note) {
  scheduleNotes = [note, ...scheduleNotes].slice(0, MAX_SCHEDULE_NOTES);
  refresh();
  emit(EVENTS.inbox);
}

/**
 * What the entry says: the question, the error, or the agent's last words.
 * @param {Tab} tab
 */
export function entryDetail(tab) {
  const a = /** @type {AgentInfo} */ (tab.agent);
  if (asksPermission(a)) return `Allow ${a.tool}?`;
  if (a.state === AGENT_STATE.error) return a.reason || a.message || 'Stopped with an error';
  return a.message || (a.state === AGENT_STATE.done ? 'Finished' : 'Waiting for you');
}

/**
 * The run and the member a team member's terminal is, for its rows; null for other terminals.
 * @param {Tab} tab
 */
function memberOf(tab) {
  const run = tab.team ? runById(tab.team.run) : null;
  return run && tab.team ? { run: run.id, runName: run.name, who: nameOf(run, tab.team.member) } : null;
}

/**
 * What a terminal's agent says now, as a note: unread unless it happened in front of the user.
 * @param {Tab} tab
 * @param {string} status
 * @returns {Note}
 */
function noteOf(tab, status) {
  const a = /** @type {AgentInfo} */ (tab.agent);
  const watched = status !== STATUS.needs && !a.unread;
  // A finish or an error keeps the whole reply and the conversation, for when its terminal is closed (Open chat).
  const kept = status === STATUS.needs ? null : { reply: a.reply ?? null, chat: closedAgentSessionOf(tab), profile: tab.profile, remote: !!a.remote };
  return { key: noteKey(tab), tabId: tab.id, status, state: a.state, detail: entryDetail(tab), at: a.newsAt ?? a.at ?? Date.now(), permission: asksPermission(a),
    seen: watched, watched, name: tabTitle(tab), wsId: tab.wsId ?? null, team: memberOf(tab), ...kept };
}

/**
 * Takes in what a terminal's agent says now, if it's news. What it asks replaces what it asked before (it waits on one
 * thing at a time); what failed or finished is kept beside the rest.
 * @param {Tab} tab
 */
function take(tab) {
  // Its terminal is gone already (its agent said its last word as it closed): no note for it.
  // A finish of an agent that waits for its background work or its workers isn't news yet (store.js, js/newsheld.js).
  if (!state.tabs.has(tab.id) || !tab.agent || tab.agent.heldDone || tab.agent.newsHeld) return;
  const status = statusOf(tab.agent.state, !!tab.team);
  const key = noteKey(tab);
  if (!status || cleared.has(key) || asks.some(n => n.key === key) || history.some(n => n.key === key)) return;
  if (skipped.skips({ tabId: tab.id, key, status, out: staysOut(getSetting(WHEN_SETTING), inFocus(tab), !!tab.alwaysNotify) })) return;
  const note = noteOf(tab, status);
  if (status === STATUS.needs) asks = [note, ...asks.filter(n => n.tabId !== tab.id)];
  else keep(addRow(history, note));
}

/** What the team runs have to tell (an accepted task, a failure, a run that looks done), once each. */
/**
 * Whether a history row is a run's goal that looks done and still waits for Finish the run: it stays unread until then,
 * so a finished run doesn't fade out with the other finishes before it's wrapped up.
 * @param {Note} n
 */
function goalWaiting(n) {
  const run = n.team?.item ? runById(n.team.run) : null;
  return !!run && goalAsk(run)?.id === n.team?.item;
}

/** Whether a history row is a run's goal that was finished (answered): it's read then. @param {Note} n */
function goalFinished(n) {
  const item = n.team?.item ? runById(n.team.run)?.inbox.find(i => i.id === n.team?.item) : null;
  return item?.kind === TEAM_INBOX.goal && !!item.answer;
}

function takeTeamEvents() {
  const now = Date.now();
  let rows = history;
  for (const run of liveRuns()) {
    for (const e of teamEvents(run, nameOf, now)) {
      if (cleared.has(e.key)) continue;
      // A goal still waiting for Finish the run is news even when the run was there before the history.
      const waits = !!e.item && goalAsk(run)?.id === e.item;
      rows = addRow(rows, { key: e.key, tabId: null, status: e.status, detail: e.detail, at: e.at, seen: quietTeams && !waits, watched: false,
        team: { run: e.run, runName: e.runName, who: e.who, item: e.item } });
    }
  }
  const finished = seenWhere(rows, goalFinished);
  if (finished.changed) rows = finished.rows;
  // What runs did before the first teams came in is old news; from then on it's new.
  if (teams.loaded) quietTeams = false;
  if (rows !== history) keep(rows);
}

/**
 * Saves the history as it is now.
 * @param {Note[]} rows
 */
function keep(rows) {
  // Rows the cap pushed out are remembered as cleared: a run that still says the same doesn't bring them back.
  const kept = new Set(rows.map(r => r.key));
  forget(history.filter(r => !kept.has(r.key) && !cleared.has(r.key)).map(r => r.key));
  history = withRepliesKept(rows);
  if (!restored) return;
  state.inbox.history = history;
  persist();
}

/** @param {string[]} keys */
function forget(keys) {
  if (!keys.length) return;
  cleared = new Set(keepCleared([...cleared], keys));
  if (restored) state.inbox.cleared = [...cleared];
}

/**
 * Clears these notes, schedule notes and agents' questions (their keys and ids), or all of them (null). Clear all
 * leaves what needs the user (it goes once answered), a run's goal still waiting for Finish the run, and the questions
 * that still wait: only their own × puts one away.
 * @param {string | string[] | null} keys
 */
export function clear(keys) {
  const these = keys === null ? null : new Set(Array.isArray(keys) ? keys : [keys]);
  const gone = [...(these ? asks.filter(n => these.has(n.key)) : []), ...history.filter(n => (these ? these.has(n.key) : !goalWaiting(n)))].map(n => n.key);
  forget(gone);
  if (these) acknowledgeWork(these);
  asks = asks.filter(n => !cleared.has(n.key));
  keep(history.filter(n => !cleared.has(n.key)));
  scheduleNotes = these ? scheduleNotes.filter(n => !these.has(n.id)) : [];
  const asked = allQuestions().filter(q => (these ? these.has(q.id) : q.status !== QUESTION_STATUS.waiting));
  if (asked.length) clearQuestions(asked.map(q => q.id));
  refresh();
  emit(EVENTS.inbox);
}

/**
 * A row was opened (clicked): a finish or an error is seen now, and dimmed, an update read.
 * @param {string} key
 */
export function markOpened(key) {
  openedQuestions.add(key);
  // A run's goal waiting for Finish the run is opened but stays unread (and so bright) until it's finished.
  const opened = openedWhere(history, n => n.key === key);
  const seen = seenWhere(opened.rows, n => n.key === key && !goalWaiting(n));
  if (opened.changed || seen.changed) keep(seen.rows);
  scheduleNotes = scheduleNotes.map(n => (n.id === key && !n.opened ? { ...n, opened: true } : n));
  refresh();
}

/** The history as it was saved, and what was cleared (main.js, once the saved state is in, by way of initInbox). */
export function restoreHistory() {
  quietTeams = state.inbox.history === undefined;
  const early = history; // what came in before (a terminal's agent that spoke while Termilly started)
  history = savedRows(state.inbox.history);
  cleared = new Set(Array.isArray(state.inbox.cleared) ? state.inbox.cleared.filter((/** @type {unknown} */ k) => typeof k === 'string') : []);
  for (const row of [...early].reverse()) if (!cleared.has(row.key)) history = addRow(history, row);
  restored = true;
  keep(history);
  takeTeamEvents();
  refresh();
}

/**
 * What a terminal says now, as its note's key; null when it's gone (EVENTS.tabClosed drops its notes).
 * @param {string} tabId
 */
function keyNow(tabId) {
  const tab = state.tabs.get(tabId);
  return tab ? noteKey(tab) : null;
}

/** Drops what needed the user and was answered; true when there was any. */
function dropAnswered() {
  const before = asks.length;
  asks = withoutAnswered(asks, keyNow, tabId => !!state.tabs.get(tabId)?.agent?.replied);
  return asks.length !== before;
}

/**
 * Takes in the work that waits for a place: kept out while the user is there, as the setting says, but once in it stays
 * in until it's answered.
 */
function takeWork() {
  const had = new Set(work.map(n => n.key));
  const when = getSetting(WHEN_SETTING);
  work = workNotes().filter(n => {
    const tab = state.tabs.get(n.tabId);
    return !!tab && (had.has(n.key) || !staysOut(when, inFocus(tab), !!tab.alwaysNotify));
  });
}

/** Takes in what the terminals say now, and shows how many need the user on the button and the taskbar. */
function refresh() {
  dropAnswered();
  for (const tab of state.tabs.values()) take(tab);
  takeWork();
  const size = needsCount();
  setCountCircle(count, countText(size));
  count.hidden = !size;
  updateBadge(size);
  button.classList.toggle('has-items', size > 0);
  button.title = `Notification center: ${size} need${size === 1 ? 's' : ''} you (Ctrl+Alt+A)`;
  for (const fn of watchers) fn();
}

/**
 * Goes to the next terminal that needs the user, after the one focused now, wrapping round. Returns false when
 * nothing does.
 */
export function jumpToNext() {
  const entries = inboxEntries();
  if (!entries.length) return false;
  const current = entries.findIndex(e => e.tab === focusedTab());
  arriveAt(entries[(current + 1) % entries.length].tab);
  return true;
}

// The global shortcut (Settings › Terminal) brought the window forward; pick the terminal.
onHost(HOST.agentsNext, () => jumpToNext());

// Taken as the agent says it, before the user sees it and it's dealt with (markSeen).
on(EVENTS.agent, tab => {
  // An answered permission goes at once, so the phone (also told of EVENTS.agent) doesn't still show it.
  if (dropAnswered()) {
    refresh();
    emit(EVENTS.inbox);
  }
  take(tab);
});
on(EVENTS.news, take);
// The user looked at the terminal: what it finished or failed is seen.
on(EVENTS.seen, tab => {
  const { rows, changed } = seenWhere(history, n => n.tabId === tab.id);
  if (!changed) return;
  keep(rows);
  refresh();
});
on(EVENTS.tabClosed, tab => {
  asks = asks.filter(n => n.tabId !== tab.id);
  skipped.forget(tab.id);
  refresh();
});
on(EVENTS.teams, () => {
  takeTeamEvents();
  refresh();
});
on(EVENTS.tab, refresh);
watchQuestions(refresh);
on(EVENTS.workspaces, refresh);
// A request kept out while the user was there comes in once they leave it unanswered: another terminal or workspace in
// focus, a team run's page put in front, a window left or minimized (HOST.windowState), or the setting changed.
on(EVENTS.focus, refresh);
on(EVENTS.teamPage, refresh);
on(EVENTS.settings, refresh);
const refreshOnceMoved = () => setTimeout(refresh, FOCUS_MOVES_MS);
onHost(HOST.windowState, refreshOnceMoved);
inEachDocument(doc => doc.defaultView?.addEventListener('blur', refreshOnceMoved));
