// @ts-check
// The state of an agent without hooks of Termilly's (OpenCode, GitHub Copilot), from what it tells its terminal itself
// (programstatus.js). Where hooks or the poll speak for a terminal, they know more, and this stays out of it.

import { AGENT_SOURCE, AGENT_STATE } from './constants.js';
import { AGENTS, agentOfProgram } from './agentkinds.js';
import { recordReport } from './agentturns.js';
import { askedSince } from './inboxanswered.js';
import { PROGRAM_STATE, readProgramStatus } from './programstatus.js';
import { agentChanged, emit, EVENTS, runsClaude } from './store.js';

/** @type {Readonly<Record<string, string>>} */
const STATE_OF = Object.freeze({
  [PROGRAM_STATE.idle]: AGENT_STATE.idle,
  [PROGRAM_STATE.working]: AGENT_STATE.working,
  [PROGRAM_STATE.blocked]: AGENT_STATE.needsInput,
  [PROGRAM_STATE.done]: AGENT_STATE.done,
  [PROGRAM_STATE.error]: AGENT_STATE.error,
});

/**
 * An agent reported in. The first report after it starts takes back the dot its own start drew: a resumed Claude Code
 * draws its screen for a few seconds before its hooks say it's there, longer than a new terminal's quiet start.
 * @param {Tab} tab
 * @param {boolean} reportedBefore whether its agent was already reporting before this report
 */
export function agentReported(tab, reportedBefore) {
  if (reportedBefore || !runsClaude(tab) || !tab.attention) return;
  tab.attention = false;
  emit(EVENTS.tab, tab);
}

/** @param {Tab} tab */
const speaksForItself = tab => tab.agent?.source === AGENT_SOURCE.program;

/** @param {Tab} tab */
const othersSpeak = tab => tab.agent?.source === AGENT_SOURCE.hooks || tab.agent?.source === AGENT_SOURCE.poll;

/**
 * Whether Termilly would notice the agent leave: it says so itself, the host sees its program, or the shell marks its prompts.
 * One it wouldn't (Copilot on a server without shell integration) would stay here for good, so its reports don't count.
 * @param {Tab} tab
 * @param {string} kind
 */
const leavingShows = (tab, kind) => !!AGENTS[kind].status?.saysExit || !!tab.shellMarks || agentOfProgram(tab.interactive) === kind;

/**
 * A program reported its state (OSC 7501). Only its own record counts: one it has for each session sums up in it.
 * @param {Tab} tab
 * @param {string} data
 */
export function programReported(tab, data) {
  if (tab.replaying || othersSpeak(tab)) return;
  const status = readProgramStatus(data);
  if (!status || status.id !== null) return;
  if (status.state === PROGRAM_STATE.clear) return programLeft(tab);
  const agent = status.app ? AGENTS[status.app] : null;
  if (!status.app || !agent?.status || !leavingShows(tab, status.app)) return;
  const before = speaksForItself(tab) ? tab.agent : null;
  // Said again (OpenCode's title changed): no news, and what the user has seen stays seen.
  if (before?.reported === status.state && before.kind === status.app) return;
  const endsTurn = agent.status.idleEndsTurn && status.state === PROGRAM_STATE.idle && before?.reported === PROGRAM_STATE.working;
  const state = endsTurn ? AGENT_STATE.done : STATE_OF[status.state];
  recordReport(tab, { source: AGENT_SOURCE.program, state });
  const now = Date.now();
  tab.agent = {
    state, source: AGENT_SOURCE.program, kind: status.app, reported: status.state, message: status.message, at: now,
    askedAt: askedSince(before, state, now),
  };
  agentReported(tab, !!before);
  agentChanged(tab);
}

/**
 * The agent that spoke for itself has left the terminal: it said so, its program is gone, or the shell shows its prompt.
 * @param {Tab} tab
 */
export function programLeft(tab) {
  if (speaksForItself(tab)) agentLeft(tab);
}

/**
 * The agent's program is gone, whoever reported it: Codex's hooks say nothing as it exits, and Claude Code's last one
 * (SessionEnd) may not come, so without this its terminal would show it working on (the Termilly view's mark).
 * @param {Tab} tab
 */
export function agentLeft(tab) {
  if (!tab.agent) return;
  recordReport(tab, { source: tab.agent.source, state: AGENT_STATE.exited });
  tab.agent = null;
  agentChanged(tab);
}
