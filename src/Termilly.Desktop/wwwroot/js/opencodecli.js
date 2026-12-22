// @ts-check
// OpenCode run with nobody watching (js/agentcli.js): its command, and what its events say.

import { AGENT_KIND } from './constants.js';
import { sessionId } from './agentrun.js';
import { promptFor } from './claudecli.js';
import { eventsIn } from './jsonlines.js';
import { modelWords } from './agentmodelwords.js';

const RUN = 'run';
const JSON_OUTPUT = Object.freeze(['--format', 'json']);
/** OpenCode's own agent that only reads and plans: for a run that may not change files, and a review. */
const READ_ONLY = Object.freeze(['--agent', 'plan']);
/** Everything it would ask for is allowed. */
const EVERYTHING = Object.freeze(['--auto']);
const SESSION = '--session';
/** A session not kept to go on from stays out of its lists. */
const NOT_KEPT = '--archived';

/**
 * OpenCode's words for a prompt. A prompt fed as the run's input goes without one: OpenCode reads it there.
 * @param {import('./agentrun.js').AgentRun} run
 */
function openCodeWords({ prompt, fed, shell, changes, all, json, review, keep, session, model }) {
  const allowed = review || !changes ? READ_ONLY : all ? EVERYTHING : [];
  const kept = session ? [SESSION, session] : keep ? [] : [NOT_KEPT];
  return [AGENT_KIND.openCode, RUN, ...(json ? JSON_OUTPUT : []), ...modelWords(AGENT_KIND.openCode, { model }), ...allowed, ...kept, ...(fed ? [] : [promptFor(prompt, shell, !json)])];
}

/** OpenCode's events that say how a run went. */
const EVENT = Object.freeze({ text: 'text', error: 'error' });

/**
 * What OpenCode's run says: the text of its last message as the reply, and whether it ended with an error. Null when it
 * printed no events: a shell that couldn't find it.
 * @param {string} output as text
 * @returns {import('./agentrun.js').AgentResult | null}
 */
function readOpenCode(output) {
  const events = eventsIn(output);
  if (!events.length) return null;
  const texts = events.filter(e => e.type === EVENT.text && e.part);
  const last = texts.at(-1)?.part.messageID;
  const reply = texts.filter(e => e.part.messageID === last).map(e => String(e.part.text ?? '')).join('');
  const error = events.findLast(e => e.type === EVENT.error);
  const why = error ? String(error.error?.message ?? 'It ended with an error.') : '';
  const turns = Math.max(1, new Set(texts.map(e => e.part.messageID)).size);
  return { reply, failed: !!error, errored: !!error, why, costUsd: null, session: sessionId(events.find(e => e.sessionID)?.sessionID), turns };
}

/** OpenCode asks to read another folder, so a folder gets no words. @type {import('./agentrun.js').UnattendedAgent} */
export const openCodeCli = Object.freeze({ words: openCodeWords, readsToo: () => [], read: readOpenCode });
