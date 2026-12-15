// @ts-check
// The done cards that wait on the user, as Needs you rows for the notification center (js/inbox.js). What each asks is
// kept with its worktree (js/worktreeaskrules.js), so it still waits after a restart; js/worktreedone.js keeps it up to
// date.

import { state, emit, persist, tabTitle, EVENTS } from './store.js';
import { AGENT_STATE } from './constants.js';
import { isBusy } from './worktreebusy.js';
import { agentKind } from './agentkinds.js';
import { isLive } from './workerrules.js';
import { STATUS } from './inboxhistory.js';
import { isReviewing } from './worktreereview.js';
import { answeredAsk } from './worktreeaskrules.js';

/** @typedef {import('./inboxhistory.js').HistoryRow} HistoryRow */
/** A card's row; turn: the row of the finish it stands in for. @typedef {HistoryRow & { tabId: string, turn: string }} WorkNote */

/**
 * The chat a terminal's card is in: a worker's is in its starter's, while that is there; else in its own.
 * @param {Tab} tab
 * @returns {Tab}
 */
export const chatOf = tab => (tab.worker && state.tabs.get(tab.worker.parent)) || tab;

/**
 * Whether a terminal's card is there, asking: not while its agent or its background tasks work, a worker hasn't reported, or a review runs,
 * nor in a terminal that doesn't show the Chat, where the card is.
 * @param {Tab} tab
 */
const asksNow = tab => !!tab.worktree?.ask?.open && !isBusy(tab) && !(tab.worker && isLive(tab.worker.state))
  && !isReviewing(tab) && !!chatOf(tab).compactView;

/** @param {Tab} tab */
const keyOf = tab => `${tab.id}:work:${tab.worktree?.ask?.work}`;

/**
 * A card's row: it opens the chat the card is in, and names the worker when that is its starter's.
 * @param {Tab} tab
 * @returns {WorkNote}
 */
function noteOf(tab) {
  const ask = /** @type {import('./worktreeaskrules.js').WorkAsk} */ (tab.worktree?.ask);
  const chat = chatOf(tab);
  const who = tab.worker && chat !== tab ? `${agentKind(tab.worker.agent).short} · ${tab.worker.job}: ` : '';
  return { key: keyOf(tab), tabId: chat.id, status: STATUS.needs, state: AGENT_STATE.attention, detail: `${who}${ask.says}`, at: ask.at,
    seen: false, name: tabTitle(chat), wsId: chat.wsId ?? null, team: null, turn: ask.turn };
}

/**
 * The rows hidden only while their agent goes on by itself, or its background tasks run: back as they were, they don't alert again (js/inboxalert.js).
 */
export const heldWork = () => [...state.tabs.values()].filter(t => t.worktree?.ask?.open && isBusy(t)).map(keyOf);

/** The cards that wait on the user now. @returns {WorkNote[]} */
export const workNotes = () => [...state.tabs.values()].filter(asksNow).map(noteOf);

/**
 * What a card in a terminal's chat (its own, or a worker's it started) asks the user now, or null.
 * @param {Tab} tab
 * @returns {string | null}
 */
export function askIn(tab) {
  for (const t of state.tabs.values()) if (asksNow(t) && chatOf(t) === tab) return t.worktree?.ask?.says ?? null;
  return null;
}

/**
 * The user answered a terminal's card, or sent its agent on: its row goes.
 * @param {Tab} tab
 * @param {import('./worktreedonerules.js').Work | null} work what its branch holds now, when known
 */
export function answerWork(tab, work) {
  const wt = tab.worktree;
  if (!wt?.ask?.open) return;
  wt.ask = answeredAsk(wt.ask, work);
  persist();
  emit(EVENTS.tab, tab);
}

/** Rows put away with Acknowledge. @param {Set<string>} keys */
export function acknowledgeWork(keys) {
  for (const tab of state.tabs.values()) if (tab.worktree?.ask?.open && keys.has(keyOf(tab))) answerWork(tab, null);
}
