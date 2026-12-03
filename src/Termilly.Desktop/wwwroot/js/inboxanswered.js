// @ts-check
// What typing tells about an agent between its hooks (js/terminals.js agentInput), and the notification center notes
// that go by themselves for it (js/inbox.js): a permission prompt allowed or denied, wherever it was answered (its
// terminal, the notification center, the phone), is no longer news. Other notes stay until cleared.

import { AGENT_STATE, CLAUDE_TOOL } from './constants.js';

/** Keys that answer a permission prompt or question: Enter, Esc, or an option's number (not moving between options). */
const ANSWER_KEY = /^(\r|\x1b|[1-9])$/;
/**
 * Keys that surely answer it: Enter picks the choice shown, Esc says no, and every prompt has a 1 and a 2. A higher
 * number may be one the prompt doesn't have (9 on Yes / No): it waits on, so only the agent's hook can tell.
 */
const SURE_ANSWER_KEY = /^(\r|\x1b|[12])$/;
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
 * settles it), unsure while the key may not have been a choice the prompt had. Typing after "done" or an error means
 * it's been seen.
 * @param {AgentInfo} agent
 * @param {string} data
 * @returns {Partial<AgentInfo> | null}
 */
export function afterInput(agent, data) {
  if (agent.state === AGENT_STATE.needsInput && ANSWER_KEY.test(data)) return { state: AGENT_STATE.working, unsure: !SURE_ANSWER_KEY.test(data) };
  // Enter or Esc after an unsure number: whatever the prompt made of the number, it's answered now.
  if (agent.state === AGENT_STATE.working && agent.unsure && SURE_ANSWER_KEY.test(data)) return { unsure: false };
  if (SEEN_BY_TYPING.has(agent.state)) return { state: AGENT_STATE.idle };
  return null;
}

/**
 * A note's key: the terminal, its agent's state and when it said it.
 * @param {{ id: string, agent?: AgentInfo | null }} tab
 */
export const noteKey = tab => `${tab.id}:${tab.agent?.state}:${tab.agent?.at ?? 0}`;

/**
 * What a terminal says now, as its note's key; null while that's only guessed from an unsure key.
 * @param {{ id: string, agent?: AgentInfo | null }} tab
 */
export const settledKey = tab => (tab.agent?.unsure ? null : noteKey(tab));

/**
 * The notes without the permission prompts already answered: their terminal surely says something else now.
 * @template {{ key: string, tabId: string, permission: boolean }} N
 * @param {N[]} notes
 * @param {(tabId: string) => string | null} keyNow what each terminal says now (settledKey), null when not sure
 * @returns {N[]}
 */
export const withoutAnswered = (notes, keyNow) => notes.filter(n => {
  const now = keyNow(n.tabId);
  return !n.permission || now === null || now === n.key;
});
