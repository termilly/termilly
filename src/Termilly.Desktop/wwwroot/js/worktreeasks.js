// @ts-check
// The done cards that wait on the user, as Needs you rows for the notification center (js/inbox.js). What each asks is
// kept with its worktree (js/worktreeaskrules.js), so it still waits after a restart; js/worktreedone.js keeps it up to
// date.

import { state, emit, persist, tabTitle, EVENTS } from './store.js';
import { AGENT_STATE, SETTING_VALUES } from './constants.js';
import { isHeld } from './worktreeheld.js';
import { isPutAway } from './worktreecardaway.js';
import { agentKind } from './agentkinds.js';
import { isLive } from './workerrules.js';
import { STATUS } from './inboxhistory.js';
import { isReviewing } from './worktreereview.js';
import { acknowledgedAsk, answeredAsk, isUnplaced } from './worktreeaskrules.js';
import { starterOf } from './focusviewrules.js';
import { chatKind } from './chatagent.js';

/** @typedef {import('./inboxhistory.js').HistoryRow} HistoryRow */
/** A card's row; turn: the row of the finish it stands in for; child: whose card it is, in its starter's chat. @typedef {HistoryRow & { tabId: string, turn: string, child?: string }} WorkNote */

const CHILD_CARD = SETTING_VALUES.childCard;

/** Whether a terminal shows the Chat, where cards are: picked, and an agent there to show it for. @param {Tab} tab */
export const showsChat = tab => !!tab.compactView && !!chatKind(tab);

/**
 * The parent whose chat a child terminal's card may be in, as Settings › Agents says; null when there is no choice: a
 * worker's is always in its starter's, and with no parent, one that shows no Chat, or one that works in the same worktree
 * (its own card says it all), it is in its own.
 * @param {Tab} tab
 * @returns {Tab | null}
 */
export function cardParent(tab) {
  const starter = state.tabs.get(starterOf(tab) ?? '');
  return !tab.worker && starter && starter !== tab && showsChat(starter) && starter.worktree?.path !== tab.worktree?.path ? starter : null;
}

/**
 * The chats a terminal's card is in, the one its Needs you row opens first. A worker's is in its starter's, while that is
 * there. Another child terminal's is where Settings › Agents says: its own chat, its parent's, or both, when
 * there is a choice (cardParent).
 * @param {Tab} tab
 * @returns {Tab[]}
 */
export function chatsOf(tab) {
  if (tab.worker) return [state.tabs.get(starterOf(tab) ?? '') ?? tab];
  const where = state.settings.agents.childCard;
  const parent = cardParent(tab);
  if (!parent || where === CHILD_CARD.child) return [tab];
  return where === CHILD_CARD.parent || !showsChat(tab) ? [parent] : [tab, parent];
}

/** The chat a terminal's Needs you row opens. @param {Tab} tab */
export const chatOf = tab => chatsOf(tab)[0];

/**
 * Whether a terminal's card is there, asking: not while something holds it (js/worktreeheld.js) or a prompt put it away
 * (js/worktreecardaway.js), a worker hasn't reported, or a review runs,
 * nor in a terminal that doesn't show the Chat, where the card is.
 * @param {Tab} tab
 */
const asksNow = tab => !!tab.worktree?.ask?.open && !isHeld(tab) && !(tab.worker && isLive(tab.worker.state))
  && !isReviewing(tab) && !!chatOf(tab).compactView && !isPutAway(chatOf(tab), tab);

/**
 * Where a terminal's news takes the user: the chat with its card, when its finish left one that asks (the row that stands
 * in for the finish opens the same); else, and when the agent asks something itself or failed, the terminal.
 * @param {Tab} tab
 */
export const newsPlaceOf = tab => ((tab.agent?.state ?? AGENT_STATE.done) === AGENT_STATE.done && asksNow(tab) ? chatOf(tab) : tab);

/** @param {Tab} tab */
const keyOf = tab => `${tab.id}:work:${tab.worktree?.ask?.work}`;

/**
 * A card's row: it opens the chat the card is in, and names the worker, or the child terminal, when that is its starter's.
 * @param {Tab} tab
 * @returns {WorkNote}
 */
function noteOf(tab) {
  const ask = /** @type {import('./worktreeaskrules.js').WorkAsk} */ (tab.worktree?.ask);
  const chat = chatOf(tab);
  const who = chat === tab ? '' : `${tab.worker ? `${agentKind(tab.worker.agent).short} · ${tab.worker.job}` : tabTitle(tab)}: `;
  return { key: keyOf(tab), tabId: chat.id, status: STATUS.needs, state: AGENT_STATE.attention, detail: `${who}${ask.says}`, at: ask.at,
    seen: false, name: tabTitle(chat), wsId: chat.wsId ?? null, team: null, turn: ask.turn, ...(chat === tab ? {} : { child: tab.id }) };
}

/**
 * The rows hidden only while something holds their card (js/worktreeheld.js), or a prompt put it away: back as they were, they don't alert again (js/inboxalert.js).
 */
export const heldWork = () => [...state.tabs.values()].filter(t => t.worktree?.ask?.open && (isHeld(t) || isPutAway(chatOf(t), t))).map(keyOf);

/** The cards that wait on the user now. @returns {WorkNote[]} */
export const workNotes = () => [...state.tabs.values()].filter(asksNow).map(noteOf);

/**
 * What a card in a terminal's chat (its own, or one's it started) asks the user now, or null.
 * @param {Tab} tab
 * @returns {string | null}
 */
export function askIn(tab) {
  for (const t of state.tabs.values()) if (asksNow(t) && chatOf(t) === tab) return t.worktree?.ask?.says ?? null;
  return null;
}

/** @param {Tab} tab @param {NonNullable<Tab['worktree']>} wt @param {import('./worktreeaskrules.js').WorkAsk} ask */
function setAsk(tab, wt, ask) {
  wt.ask = ask;
  persist();
  emit(EVENTS.tab, tab);
}

/**
 * The user answered a terminal's card, or sent its agent on: its row goes.
 * @param {Tab} tab
 * @param {import('./worktreedonerules.js').Work | null} work what its branch holds now, when known
 */
export function answerWork(tab, work) {
  const wt = tab.worktree;
  // One acknowledged keeps the work it was about: anything new on the branch since still gets a row of its own.
  if (wt && isUnplaced(wt.ask)) setAsk(tab, wt, answeredAsk(wt.ask, wt.ask.open ? work : null));
}

/** Rows put away with Acknowledge: the cards still ask, and Waiting for you still lists them. @param {Set<string>} keys */
export function acknowledgeWork(keys) {
  for (const tab of state.tabs.values()) {
    const wt = tab.worktree;
    if (wt?.ask?.open && keys.has(keyOf(tab))) setAsk(tab, wt, acknowledgedAsk(wt.ask));
  }
}
