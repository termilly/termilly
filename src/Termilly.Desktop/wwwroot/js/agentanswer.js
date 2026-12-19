// @ts-check
// An answer to an agent that waits, typed into its terminal as if from the keyboard: Approve, Approve and don't ask
// again, Reject, or a reply in the user's own words. The terminal is checked to still be waiting before anything is
// typed. Used by the phones (js/phone.js) and the notification center (js/inboxpanel.js).

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { state, on, runningAgent, EVENTS } from './store.js';
import { agentKind } from './agentkinds.js';
import { showToast } from './toasts.js';
import { AGENT_STATE } from './constants.js';
import { asksPermission } from './inboxanswered.js';
import { agentInput } from './terminals.js';
import { beforeEnter } from './api.js';
import { menuKey } from './compactcard.js';

/** Claude Code's permission prompt: Enter takes "Yes", 2 "Yes, and don't ask again", Esc "No, and tell Claude". */
const KEYS = Object.freeze({ approve: '\r', reject: '\x1b' });
/**
 * A permission prompt's "Yes, and don't ask again" choice (or "Yes, allow all edits"), as Claude Code draws it: its
 * number. Not every prompt has one (a command it won't remember, like rm, has only Yes and No), and where it has, it's
 * not always 2, so it's read off the screen.
 */
const ALWAYS = /^\W*(\d)\.\s*Yes, (?:and don.t ask again|allow all)/i;
/** How far above the screen's bottom the prompt's choices are looked for (lines). */
const PROMPT_LINES = 40;
/** The answers. */
export const ANSWER = Object.freeze({ approve: 'approve', always: 'always', reject: 'reject', reply: 'reply' });
/** After Esc, Claude Code takes a moment to show its prompt for what to do instead; then the text, then Enter. */
const AFTER_ESC_MS = 400;
/** Why nothing was typed: the terminal closed, or its prompt went (answered at the PC, the agent moved on). */
export const NOT_ANSWERED = Object.freeze({
  gone: 'That terminal is gone.',
  noLongerAsks: 'That terminal isn’t waiting for a yes or no any more.',
});
/** Why a reply to a question didn't all go: the agent moved on meanwhile. */
const CHANGED = 'The question changed while sending. Check the terminal.';
/** The states in which an agent waits for the user. */
/** @type {Set<string>} */
const WAITING_STATES = new Set([AGENT_STATE.needsInput, AGENT_STATE.attention, AGENT_STATE.error]);

/**
 * Waiting on a permission prompt (not a question, which needs typing).
 * @param {Tab} tab
 */
export const awaitsPermission = tab => asksPermission(tab.agent);

/**
 * Whether its agent waits for the user: a permission, a question, its attention, or after an error.
 * @param {Tab} tab
 */
export const isWaiting = tab => !!tab.agent && WAITING_STATES.has(tab.agent.state);

/**
 * The key that picks the prompt's "don't ask again" choice, read off the terminal's screen; null when it has none.
 * @param {Tab} tab
 */
export function alwaysKey(tab) {
  const term = tab.view?.term;
  if (!term) return null;
  const buffer = term.buffer.active;
  for (let y = buffer.length - 1; y >= Math.max(0, buffer.length - PROMPT_LINES); y--) {
    const found = ALWAYS.exec(buffer.getLine(y)?.translateToString(true) ?? '');
    if (found) return found[1];
  }
  return null;
}

/** @param {number} ms */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Types an answer into a terminal that still waits for one. Throws, with a message for the user, when it can't.
 * @param {{ pane?: string, choice?: string, text?: string }} args
 */
export async function answerAgent({ pane, choice, text }) {
  const tab = state.tabs.get(pane ?? '');
  if (!tab || tab.exited) throw new Error(NOT_ANSWERED.gone);
  if (choice === ANSWER.reply) {
    if (!text?.trim()) throw new Error('The reply is empty.');
    if (!isWaiting(tab)) throw new Error('That terminal isn’t waiting for you any more.');
    // A question with a row for words of the user's own gets them there: typed over its choices, words that start
    // with a choice's number would pick that choice.
    // The view only when it's needed: it brings the whole page with it (the phone's and the panel's tests load this).
    const { menuOf, replyInWords } = await import('./compact.js');
    const question = tab.agent?.state === AGENT_STATE.needsInput ? menuOf(tab) : null;
    if (question?.typed) {
      if (!await replyInWords(tab, question.typed, text.trim(), menuKey(question))) throw new Error(CHANGED);
      return { answered: choice };
    }
    // A permission prompt first gets "No, tell Claude what to do instead" (Esc); then the words, then Enter.
    if (awaitsPermission(tab)) {
      send(PAGE.input, { id: tab.id, data: KEYS.reject });
      await pause(AFTER_ESC_MS);
    }
    send(PAGE.input, { id: tab.id, data: text });
    await beforeEnter(tab); // Codex loses an Enter that comes while it still takes in a long text
    send(PAGE.input, { id: tab.id, data: '\r' });
    agentInput(tab, '\r');
    return { answered: choice };
  }
  if (!awaitsPermission(tab)) throw new Error(NOT_ANSWERED.noLongerAsks);
  if (choice === ANSWER.approve && await approvedInDialog(tab)) return { answered: choice };
  const key = choice === ANSWER.always ? alwaysKey(tab) : /** @type {Record<string, string>} */ (KEYS)[choice ?? ''];
  if (!key) throw new Error(choice === ANSWER.always ? 'This prompt has no "don\'t ask again". Nothing was typed.' : 'Not an answer.');
  send(PAGE.input, { id: tab.id, data: key });
  agentInput(tab, key); // answered, as from the keyboard here: no longer waiting
  return { answered: choice };
}

/**
 * Allows what an agent asks in a dialog of its own (AgentKind.asksInDialog): Enter alone takes the row its pointer is
 * on, and nothing while part of the dialog is out of sight, so the Chat's reading of it gives the Yes. False for an
 * agent that asks no such way, or shows no such dialog now.
 * @param {Tab} tab
 */
async function approvedInDialog(tab) {
  if (!agentKind(runningAgent(tab)).asksInDialog) return false;
  // The view only when it's needed, as for a reply.
  const { approveDialog } = await import('./compact.js');
  if (!approveDialog(tab)) return false;
  agentInput(tab, KEYS.approve); // answered, as from the keyboard here: no longer waiting
  return true;
}

// Allow or Deny on a Chat card (js/compact.js), answered as the notification center answers it; what stops it is said
// in a toast in the card's window.
on(EVENTS.answerPermission, (/** @type {{ tab: Tab, allow: boolean, doc: Document }} */ { tab, allow, doc }) => {
  answerAgent({ pane: tab.id, choice: allow ? ANSWER.approve : ANSWER.reject })
    .catch((/** @type {Error} */ e) => showToast({ text: e.message }, doc));
});
