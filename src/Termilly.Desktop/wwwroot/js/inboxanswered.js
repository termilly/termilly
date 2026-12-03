// @ts-check
// What typing tells about an agent between its hooks (js/terminals.js agentInput), and the notification center notes
// that go by themselves for it (js/inbox.js): a permission prompt allowed or denied, wherever it was answered (its
// terminal, the notification center, the phone), is no longer news. Other notes stay until cleared.

import { AGENT_STATE, CLAUDE_TOOL } from './constants.js';

/** Keys that answer a prompt whatever its choices: Enter picks the choice shown, Esc says no. */
const PICK_OR_CANCEL = /^(\r|\x1b)$/;
/** A choice's number typed: it answers only if the prompt has that choice (9 on Yes / No doesn't, and it asks on). */
const CHOICE_KEY = /^[1-9]$/;
/** A prompt's choice as the agent draws it ("❯ 1. Yes", "  3. No"): its number. */
const CHOICE_LINE = /^\W*([1-9])\.\s+\S/;
/** Every prompt has at least these choices, so their numbers answer even when its choices can't be read. */
const FEWEST_CHOICES = 2;
/** How far above the cursor a prompt's last choice is looked for (lines). */
const PROMPT_LINES = 20;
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
  if (SEEN_BY_TYPING.has(agent.state)) return { state: AGENT_STATE.idle };
  return null;
}

/**
 * How many choices the prompt on screen has: the number of its last choice, the first one found going up from the
 * cursor; FEWEST_CHOICES when none is there.
 * @param {string[]} lines the screen's lines, the cursor's last
 */
export function highestChoice(lines) {
  for (const line of lines.slice(-PROMPT_LINES).reverse()) {
    const found = CHOICE_LINE.exec(line);
    if (found) return Number(found[1]);
  }
  return FEWEST_CHOICES;
}

/**
 * A terminal's lines up to its cursor, as text (none before its xterm is there).
 * @param {{ view?: { term: any } | null }} tab
 * @returns {string[]}
 */
export function linesToCursor(tab) {
  const buffer = tab.view?.term?.buffer.active;
  if (!buffer) return [];
  const last = buffer.baseY + buffer.cursorY;
  const lines = [];
  for (let y = Math.max(0, last - PROMPT_LINES); y <= last; y++) lines.push(buffer.getLine(y)?.translateToString(true) ?? '');
  return lines;
}

/**
 * A note's key: the terminal, its agent's state and when it said it.
 * @param {{ id: string, agent?: AgentInfo | null }} tab
 */
export const noteKey = tab => `${tab.id}:${tab.agent?.state}:${tab.agent?.at ?? 0}`;

/**
 * The notes without the permission prompts already answered: their terminal says something else now.
 * @template {{ key: string, tabId: string, permission: boolean }} N
 * @param {N[]} notes
 * @param {(tabId: string) => string | null} keyNow what each terminal says now (noteKey), null when it's gone
 * @returns {N[]}
 */
export const withoutAnswered = (notes, keyNow) => notes.filter(n => {
  const now = keyNow(n.tabId);
  return !n.permission || now === null || now === n.key;
});
