// @ts-check
// GitHub Copilot run with nobody watching (js/agentcli.js): its command, and what its events say.

import { AGENT_KIND } from './constants.js';
import { sessionId } from './agentrun.js';
import { promptFor } from './claudecli.js';
import { eventsIn } from './jsonlines.js';
import { modelWords } from './agentmodelwords.js';

const PROMPT = '-p';
const JSON_OUTPUT = Object.freeze(['--output-format', 'json']);
const ADD_DIR = '--add-dir';
const RESUME = '--resume=';
/** It never stops to ask: nobody would answer. */
const NOBODY_ASKS = '--no-ask-user';
/** What it may do: read only (no writes, no commands), a review (commands it knows only read run), changes, everything. */
const READ_ONLY = Object.freeze(['--deny-tool=write', '--deny-tool=shell']);
const REVIEW = Object.freeze(['--deny-tool=write']);
const CHANGES = Object.freeze(['--allow-tool=write']);
const EVERYTHING = Object.freeze(['--allow-all']);

/**
 * Copilot's words for a prompt. A prompt fed as the run's input goes without -p: Copilot reads it there.
 * @param {import('./agentrun.js').AgentRun} run
 */
function copilotWords({ prompt, fed, shell, changes, all, json, review, session, reads, model, effort }) {
  const allowed = review ? REVIEW : !changes ? READ_ONLY : all ? EVERYTHING : CHANGES;
  return [AGENT_KIND.copilot, ...(fed ? [] : [PROMPT, promptFor(prompt, shell, !json)]), ...(reads ? [ADD_DIR, reads] : []),
    ...(json ? JSON_OUTPUT : []), ...modelWords(AGENT_KIND.copilot, { model, effort }), ...allowed, ...(session ? [RESUME + session] : []), NOBODY_ASKS];
}

/** Copilot's events that say how a run went. */
const EVENT = Object.freeze({ message: 'assistant.message', error: 'session.error', result: 'result', started: 'session.start' });

/**
 * What Copilot's run says: its last message as the reply, and whether it ended with an error. Null when it printed no
 * events: a shell that couldn't find it.
 * @param {string} output as text
 * @returns {import('./agentrun.js').AgentResult | null}
 */
function readCopilot(output) {
  const events = eventsIn(output);
  if (!events.length) return null;
  const reply = events.findLast(e => e.type === EVENT.message)?.data?.content ?? '';
  const error = events.findLast(e => e.type === EVENT.error);
  const result = events.findLast(e => e.type === EVENT.result);
  const errored = !!error || (typeof result?.exitCode === 'number' && result.exitCode !== 0);
  const why = errored ? String(error?.data?.message ?? 'It ended with an error.') : '';
  const session = result?.sessionId ?? events.find(e => e.type === EVENT.started)?.data?.sessionId;
  return { reply: String(reply), failed: errored, errored, why, costUsd: null, session: sessionId(session), turns: Math.max(1, events.filter(e => e.type === EVENT.message).length) };
}

/** @type {import('./agentrun.js').UnattendedAgent} */
export const copilotCli = Object.freeze({ words: copilotWords, readsToo: folder => [ADD_DIR, folder], read: readCopilot });
