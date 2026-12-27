// @ts-check
// A summary of a chat, written by its own agent out of sight: in a copy of the conversation, so the chat itself never
// hears of it, or, for an agent that can't be asked in a copy, from the conversation's text.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { runningAgent } from './store.js';
import { agentSessionOf } from './agentsession.js';
import { tabFolder } from './gitstatus.js';
import { askOutOfSight } from './agentask.js';
import { forksUnattended } from './agentcli.js';
import { localProfile } from './teamterminals.js';
import { taskOnText } from './handoverrules.js';

/** How long a summary may take: a long conversation is read again first. */
const LIMIT_SECONDS = 300;
/** How many parts of the conversation, the newest, an agent that is given its text reads (C#'s ConversationText). */
const MOST_PARTS = 3;

/** Whose conversation it is: the agent, its session and where it works. @typedef {{ agent: string, session: string, folder: string | null }} Talk */

/**
 * The conversation a terminal's agent is in; null before it has one.
 * @param {Tab} tab
 * @returns {Talk | null}
 */
export function talkOf(tab) {
  const agent = runningAgent(tab);
  const kept = agentSessionOf(tab);
  return agent && kept && !tab.agent?.unused ? { agent, session: kept.agentSession, folder: kept.agentFolder ?? tabFolder(tab) } : null;
}

/**
 * The newest parts of a conversation as text, in the order they were said.
 * @param {Talk} talk
 */
async function textOf(talk) {
  /** @type {string[]} */
  const parts = [];
  for (let part = 1; part <= MOST_PARTS; part++) {
    const reply = await request(PAGE.handoverPart, { ...talk, part });
    if (reply.problem) throw new Error(reply.problem);
    if (reply.text) parts.unshift(reply.text);
    if (part >= reply.parts) break;
  }
  return parts.join('\n\n');
}

/**
 * Asks a chat's agent for a summary; throws an error that says why there is none.
 * @param {Talk} talk
 * @param {string} task
 * @param {(stop: () => void) => void} [onStart] gets what stops it
 * @returns {Promise<string>}
 */
export async function writeSummary(talk, task, onStart) {
  const profile = localProfile();
  if (!profile || !talk.folder) throw new Error('There’s no shell on this computer to ask it in.');
  const inCopy = forksUnattended(talk.agent);
  const prompt = inCopy ? task : taskOnText(task, await textOf(talk));
  const { answer } = await askOutOfSight({ kind: talk.agent, folder: talk.folder, profile, prompt, fork: inCopy ? talk.session : null, limitSeconds: LIMIT_SECONDS, onStart });
  return answer;
}
