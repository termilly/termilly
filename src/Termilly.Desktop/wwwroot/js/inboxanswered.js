// @ts-check
// What typing tells about an agent between its hooks (js/terminals.js agentInput), and the notification center notes
// that go by themselves for it (js/inbox.js): a permission prompt allowed or denied, wherever it was answered (its
// terminal, the notification center, the phone), is no longer news, nor is anything else that needed the user and was
// answered. Done and Errors notes stay until cleared.

import { AGENT_STATE, CLAUDE_TOOL, HOOK_EVENT } from './constants.js';
import { readMenu, firstChoiceLine } from './compactcard.js';
import { STATUS } from './inboxhistory.js';

/** Keys that answer a prompt whatever its choices: Enter picks the choice shown, Esc says no. */
const PICK_OR_CANCEL = /^(\r|\x1b)$/;
/** A choice's number typed: it answers only if the prompt has that choice (9 on Yes / No doesn't, and it asks on). */
const CHOICE_KEY = /^[1-9]$/;
/** Every prompt has at least these choices, so their numbers answer even when its choices can't be read. */
const FEWEST_CHOICES = 2;
/** A blank line, or one with only the sides of the box a prompt may be drawn in: the end of the prompt's choices. */
const BLANK = /^[\s│┃]*$/;
/** States that typing deals with: the user has seen them. */
const SEEN_BY_TYPING = new Set(/** @type {string[]} */ ([AGENT_STATE.done, AGENT_STATE.error, AGENT_STATE.attention]));

/**
 * Whether an agent waits for a permission (Allow or Deny), not a reply or a question.
 * @param {{ state?: string, tool?: string | null } | null | undefined} agent
 */
export const asksPermission = agent => agent?.state === AGENT_STATE.needsInput && !!agent.tool && agent.tool !== CLAUDE_TOOL.askUserQuestion;

/**
 * What a key typed into an agent's terminal changes about it; null when nothing. Answering a question or a permission
 * prompt sends it back to work (no hook reports that until the next tool; if the answer was "no", its progress report
 * settles it). A number the prompt doesn't have leaves it asking. Typing after "done" or an error means it's been seen.
 * @param {AgentInfo} agent
 * @param {string} data
 * @param {number} [choices] how many choices the prompt has (highestChoice)
 * @returns {Partial<AgentInfo> | null}
 */
export function afterInput(agent, data, choices = FEWEST_CHOICES) {
  const answers = PICK_OR_CANCEL.test(data) || (CHOICE_KEY.test(data) && Number(data) <= Math.max(choices, FEWEST_CHOICES));
  if (agent.state === AGENT_STATE.needsInput && answers) return { state: AGENT_STATE.working };
  // Typing at its bell answers it: idle as when it's only looked at, but its Needs you row goes (withoutAnswered).
  if (agent.state === AGENT_STATE.attention) return { state: AGENT_STATE.idle, replied: true };
  if (SEEN_BY_TYPING.has(agent.state)) return { state: AGENT_STATE.idle };
  return null;
}

/**
 * How many choices the prompt on screen has: its choices numbered 1, 2, 3 and on, in one block from its first to the
 * first blank line under it. Only a prompt the agent draws counts (the compact card's: choices numbered from 1 with
 * its pointer on one), not numbered output near it ("9. Ship" before the prompt is drawn, or under it after a blank
 * line); FEWEST_CHOICES when there's none.
 * @param {string[]} lines the screen's lines (compactdrawer.js screenRows)
 */
export function highestChoice(lines) {
  const first = firstChoiceLine(lines);
  if (first < 0) return FEWEST_CHOICES;
  const gap = lines.findIndex((line, i) => i > first && BLANK.test(line));
  const menu = readMenu(gap < 0 ? lines : lines.slice(0, gap));
  if (!menu) return FEWEST_CHOICES;
  let count = 0;
  for (const choice of menu.choices) {
    if (Number(choice.key) !== count + 1) break;
    count++;
  }
  return count;
}

/**
 * When the agent began asking what it asks now: a report that still needs input (Claude Code's Notification after its
 * PermissionRequest, the poll's) asks the same question, so keeps the time; one after anything else asks anew.
 * @param {{ state: string, askedAt?: number | null } | null | undefined} before what the agent said last
 * @param {string} state what it says now
 * @param {number} now
 * @returns {number | null} null while it doesn't need input
 */
export function askedSince(before, state, now) {
  if (state !== AGENT_STATE.needsInput) return null;
  return before?.state === AGENT_STATE.needsInput && before.askedAt ? before.askedAt : now;
}

/**
 * The shell command the agent asks to run, exactly, for the permission dialog: its PermissionRequest passes it, the
 * reports that still need input after it keep it, and anything else ends it.
 * @param {{ state: string, asked?: string | null } | null | undefined} before what the agent said last
 * @param {{ state: string, event?: string, command?: string | null }} report what it says now
 * @returns {string | null}
 */
export function askedCommand(before, report) {
  if (report.event === HOOK_EVENT.permissionRequest) return report.command ?? null;
  return report.state === AGENT_STATE.needsInput && before?.state === AGENT_STATE.needsInput ? before.asked ?? null : null;
}

/**
 * A note's key: the terminal, its agent's state and when it said it.
 * @param {{ id: string, agent?: AgentInfo | null }} tab
 */
export const noteKey = tab => `${tab.id}:${tab.agent?.state}:${tab.agent?.at ?? 0}`;

/** A note's key says what its agent was doing: the state between the terminal and the time (noteKey). */
const STATE_IN_KEY = /:([^:]*):[^:]*$/;
const stateOfKey = (/** @type {string} */ key) => STATE_IN_KEY.exec(key)?.[1];

/**
 * The notes without what needed the user and was answered: its agent went on (allowed, denied, replied to, wherever).
 * An agent left idle was only looked at (its bell seen, its terminal focused): its note stays until answered or
 * acknowledged. Done and Errors notes are history and always stay.
 * @template {{ key: string, tabId: string | null, permission?: boolean, status?: string }} N
 * @param {N[]} notes
 * @param {(tabId: string) => string | null} keyNow what each terminal says now (noteKey), null when it's gone
 * @param {(tabId: string) => boolean} [replied] whether typing answered the terminal's bell (afterInput)
 * @returns {N[]}
 */
export const withoutAnswered = (notes, keyNow, replied = () => false) => notes.filter(n => {
  if (!n.permission && n.status !== STATUS.needs) return true;
  const now = n.tabId ? keyNow(n.tabId) : null;
  if (now === null || now === n.key) return true;
  return !n.permission && stateOfKey(now) === AGENT_STATE.idle && !replied(/** @type {string} */ (n.tabId));
});
