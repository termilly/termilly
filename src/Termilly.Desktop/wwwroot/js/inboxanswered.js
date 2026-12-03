// @ts-check
// Notification center notes that go by themselves (js/inbox.js): a permission prompt allowed or denied, wherever it
// was answered (its terminal, the notification center, the phone), is no longer news. Other notes stay until cleared.

import { AGENT_STATE, CLAUDE_TOOL } from './constants.js';

/**
 * Whether an agent waits for a permission (Allow or Deny), not a reply or a question.
 * @param {{ state?: string, tool?: string | null } | null | undefined} agent
 */
export const asksPermission = agent => agent?.state === AGENT_STATE.needsInput && !!agent.tool && agent.tool !== CLAUDE_TOOL.askUserQuestion;

/**
 * The notes without the permission prompts already answered: their terminal says something else now.
 * @template {{ key: string, tabId: string, permission: boolean }} N
 * @param {N[]} notes
 * @param {(tabId: string) => string | undefined} keyNow what each terminal says now (its note's key)
 * @returns {N[]}
 */
export const withoutAnswered = (notes, keyNow) => notes.filter(n => !n.permission || keyNow(n.tabId) === n.key);
