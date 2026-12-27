// @ts-check
// Codex run with nobody watching (js/agentcli.js): its command, and what its events say.

import { AGENT_KIND } from './constants.js';
import { sessionId } from './agentrun.js';
import { eventsIn } from './jsonlines.js';
import { modelWords } from './agentmodelwords.js';

/** Codex without a conversation: one prompt, in any folder. Its events as JSON lines, where its answer is read. */
const CODEX_RUN = Object.freeze([AGENT_KIND.codex, 'exec']);
const CODEX_ANYWHERE = '--skip-git-repo-check';
const CODEX_JSON = '--json';
/** Codex going on with a session it kept. That command has no --sandbox: its sandbox is set as a setting instead. */
const CODEX_RESUME = 'resume';
/** Codex asked in a copy of a session, which itself stays as it is; like CODEX_RESUME it takes no --sandbox. */
const CODEX_FORK = 'fork';
const CODEX_RESUME_CHANGES = Object.freeze(['-c', 'sandbox_mode=workspace-write']);
/** Going on with a session that only reads (a schedule's answer, corrected after a review). */
const CODEX_RESUME_READ_ONLY = Object.freeze(['-c', 'sandbox_mode=read-only']);
/** As Claude Code's NO_SESSION (claudecli.js). */
const CODEX_NO_SESSION = '--ephemeral';
/** Codex's sandboxes: reading only (a prompt that may not change files, a review), or writing in its folder. */
const CODEX_READ_ONLY = Object.freeze(['--sandbox', 'read-only']);
const CODEX_CHANGES = Object.freeze(['--sandbox', 'workspace-write']);
/** Everything is allowed, as Claude Code's EVERYTHING: Codex's Full Access. */
export const CODEX_EVERYTHING = Object.freeze(['--dangerously-bypass-approvals-and-sandbox']);
/** Codex's word for a prompt that comes as its input. */
const CODEX_FROM_INPUT = '-';

/** What stands in for a percent sign in a prompt for Codex (codexPrompt). */
const WIDE_PERCENT = '\uFF05';

/**
 * A prompt as Codex can be handed it. On Windows Codex is npm's codex.cmd, so cmd reads its command line: that ends at the first
 * line break (the rest of a prompt was lost), a double quote inside it ends the quoting, after which an & would run as a command,
 * and %NAME% is filled in. So the prompt goes on one line, with no double quote and no percent sign in it. Another agent's reply
 * is part of a review's prompt, so what's in it isn't ours to choose.
 * @param {string} prompt
 */
const codexPrompt = prompt => prompt.trim().replace(/\s*\r?\n\s*/g, ' ').replaceAll('"', "'").replaceAll('%', WIDE_PERCENT);

/**
 * Codex's words for a prompt. Without a conversation it asks nobody: its sandbox is what it may do.
 * @param {import('./agentrun.js').AgentRun} run
 */
function codexWords({ prompt: asked, fed, changes, all, json, review, keep, session, fork, model, effort }) {
  const prompt = fed ? CODEX_FROM_INPUT : codexPrompt(asked);
  const flags = [CODEX_ANYWHERE, ...(json ? [CODEX_JSON] : []), ...modelWords(AGENT_KIND.codex, { model, effort })];
  // Only ever to be asked something: the copy reads, and isn't kept.
  if (fork) return [...CODEX_RUN, CODEX_FORK, ...flags, CODEX_NO_SESSION, ...CODEX_RESUME_READ_ONLY, fork, prompt];
  if (session) {
    const sandbox = review || !changes ? CODEX_RESUME_READ_ONLY : all ? CODEX_EVERYTHING : CODEX_RESUME_CHANGES;
    return [...CODEX_RUN, CODEX_RESUME, ...flags, ...sandbox, session, prompt];
  }
  const sandbox = review || !changes ? CODEX_READ_ONLY : all ? CODEX_EVERYTHING : CODEX_CHANGES;
  return [...CODEX_RUN, ...flags, ...(keep ? [] : [CODEX_NO_SESSION]), ...sandbox, prompt];
}

/** Codex's events (its JSON lines) that say how a run went. */
const CODEX_EVENT = Object.freeze({ item: 'item.completed', message: 'agent_message', thinking: 'reasoning', done: 'turn.completed', failed: 'turn.failed', error: 'error', started: 'thread.started' });

/**
 * How many times its model answered: each command, edit or message is one; what it only thought isn't.
 * @param {any[]} events
 */
const turnsIn = events => Math.max(1, events.filter(e => e.type === CODEX_EVENT.item && e.item?.type !== CODEX_EVENT.thinking).length);

/**
 * What Codex's run says: its last message as the reply, and whether its turn failed. Null when it printed no events: a shell
 * that couldn't find it.
 * @param {string} output as text
 * @returns {import('./agentrun.js').AgentResult | null}
 */
function readCodex(output) {
  const events = eventsIn(output);
  if (!events.length) return null;
  const reply = events.findLast(e => e.type === CODEX_EVENT.item && e.item?.type === CODEX_EVENT.message)?.item.text ?? '';
  const error = events.findLast(e => e.type === CODEX_EVENT.failed || e.type === CODEX_EVENT.error);
  const errored = !!error && !events.some(e => e.type === CODEX_EVENT.done);
  const why = errored ? String(error.error?.message ?? error.message ?? 'It ended with an error.') : '';
  const thread = events.find(e => e.type === CODEX_EVENT.started)?.thread_id;
  return { reply: String(reply), failed: errored, errored, why, costUsd: null, session: sessionId(thread), turns: turnsIn(events) };
}

/** Codex reads everywhere, so a folder needs no words. @type {import('./agentrun.js').UnattendedAgent} */
export const codexCli = Object.freeze({ words: codexWords, readsToo: () => [], read: readCodex, forks: true });
