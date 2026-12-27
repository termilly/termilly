// @ts-check
// An agent's command line, for runs with nobody watching (js/schedules.js, js/todorun.js): how it's asked, and what its answer
// says. Each agent's own part is in its module (claudecli.js, codexcli.js, copilotcli.js, opencodecli.js).

import { PROFILE_ICON, AGENT_KIND } from './constants.js';
import { commandLine } from './quoting.js';
import { sessionId } from './agentrun.js';
import { claudeCli } from './claudecli.js';
import { codexCli } from './codexcli.js';
import { copilotCli } from './copilotcli.js';
import { openCodeCli } from './opencodecli.js';

/** @typedef {import('./agentrun.js').AgentResult} AgentResult */

/** What runs Claude Code. */
export const AGENT_COMMAND = 'claude';
/** The first lines of a reply, for a notification. */
const NOTICE_CHARS = 280;

/**
 * The agents that can run with nobody watching (agentkinds.js says so too: unattended).
 * @type {Readonly<Record<string, import('./agentrun.js').UnattendedAgent>>}
 */
export const UNATTENDED = Object.freeze({ [AGENT_KIND.claude]: claudeCli, [AGENT_KIND.codex]: codexCli, [AGENT_KIND.copilot]: copilotCli, [AGENT_KIND.openCode]: openCodeCli });

/**
 * An agent's part, or undefined when it can't run with nobody watching. None named is Claude Code (what was saved before there were others).
 * @param {string | null | undefined} kind
 */
const unattended = kind => UNATTENDED[kind || AGENT_KIND.claude];

/**
 * Why an agent can't run with nobody watching, or null when it can.
 * @param {string | null | undefined} kind
 */
export const unattendedProblem = kind => (unattended(kind) ? null : `Termilly can’t run ${kind} out of sight.`);

/** Whether an agent can be asked out of sight in a copy of one of its sessions (agentCommand's fork). @param {string} kind */
export const forksUnattended = kind => !!unattended(kind)?.forks;

/**
 * The words that let an agent read a folder outside the one it works in (a task's attached files) without asking; none for one
 * that needs none.
 * @param {string} kind
 * @param {string | null | undefined} folder
 */
export const readsToo = (kind, folder) => (folder ? unattended(kind)?.readsToo(folder) ?? [] : []);

/**
 * The longest prompt that goes on a command line. Windows takes 32,767 characters, of which PowerShell's encoding leaves about
 * 12,000, and npm's codex.cmd takes 8,191; quoting can make it twice as long.
 */
const MAX_PROMPT_CHARS = 3000;
/** The shells the host can give a run's input in (C#'s RunInput): those on this computer. */
const TAKES_INPUT = Object.freeze([PROFILE_ICON.powerShell, PROFILE_ICON.cmd, PROFILE_ICON.bash, PROFILE_ICON.wsl]);

/**
 * What an agent run out of sight reads as its input: the prompt, whole, when it's too long for a command line (agentCommand
 * then leaves it out), else null. A server's run has only its command line.
 * @param {string} prompt
 * @param {string} [shell] a profile's icon
 */
export const agentInput = (prompt, shell) => (prompt.trim().length > MAX_PROMPT_CHARS && TAKES_INPUT.some(s => s === shell) ? prompt.trim() : null);

/**
 * The command for a prompt.
 * @param {string} prompt
 * @param {{ kind?: string | null, shell?: string, changes?: boolean, all?: boolean, json?: boolean, ask?: boolean, review?: boolean,
 *   keep?: boolean, resume?: string | null, fork?: string | null, reads?: string | null, model?: string, effort?: string, turns?: number | null }} options
 *   kind: the agent (AGENT_KIND), Claude Code when not said. json: the answer comes as one result, to read; else as text, for a
 *   terminal someone may look at; a long prompt is then left out, for the run's input (agentInput). ask: what it may not do it asks the user, through the host (Claude Code only). all: with
 *   changes, it may do anything without asking. review: it reads and looks at what changed, and changes nothing. keep: its
 *   session is kept, to go on from later. resume: the session it goes on from (what its earlier result said, readResult), kept on.
 *   fork: the session it is asked in a copy of (forksUnattended); the copy isn't kept, and that session stays as it is.
 *   reads: a folder it may read besides its own (a task's attached files). model, effort: its own when left out. turns: the most it
 *   may take (only Claude Code can be told).
 */
export function agentCommand(prompt, { kind = null, shell, changes = false, all = false, json = false, ask = false, review = false, keep = false, resume = null, fork = null, reads = null, model = '', effort = '', turns = null }) {
  const agent = unattended(kind);
  // Never another agent's command instead: what it may do wouldn't be what was picked.
  if (!agent) throw new Error(unattendedProblem(kind) ?? '');
  const fed = json && agentInput(prompt, shell) !== null;
  return commandLine(agent.words({ prompt, fed, shell, changes, all, json, ask, review, keep, session: sessionId(resume), fork: sessionId(fork), reads, model, effort, turns }), shell);
}

/**
 * The start of a reply, for a notification.
 * @param {string} reply
 */
export function noticeOf(reply) {
  const text = reply.trim();
  return text.length > NOTICE_CHARS ? `${text.slice(0, NOTICE_CHARS - 1).trimEnd()}…` : text;
}

/**
 * What a run's output says, when it's the agent's result: its reply, whether it failed, and why. Null for anything else: a shell
 * that couldn't find it, or an agent that can't run out of sight.
 * @param {string} output as text
 * @param {string | null} [kind] the agent (AGENT_KIND), Claude Code when not said
 * @returns {AgentResult | null}
 */
export const readResult = (output, kind) => unattended(kind)?.read(output) ?? null;

/**
 * The reply in a run's output when it isn't known which agent ran (a kept report), or null.
 * @param {string} output as text
 */
export function replyIn(output) {
  for (const agent of Object.values(UNATTENDED)) {
    const reply = agent.read(output)?.reply;
    if (reply) return reply;
  }
  return null;
}
