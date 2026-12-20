// @ts-check
// The state of an agent without hooks of Termilly's (OpenCode, GitHub Copilot), from what it tells its terminal itself
// (programstatus.js). Where hooks or the poll speak for a terminal, they know more, and this stays out of it.

import { AGENT_SOURCE, AGENT_STATE } from './constants.js';
import { AGENTS, agentOfProgram, SESSION_ID } from './agentkinds.js';
import { agentNamedTask } from './taskname.js';
import { recordReport } from './agentturns.js';
import { askedSince } from './inboxanswered.js';
import { PROGRAM_STATE, readProgramStatus } from './programstatus.js';
import { errorOnScreen } from './agenterror.js';
import { agentChanged, emit, EVENTS, runsClaude } from './store.js';
import { send } from './host.js';
import { PAGE } from './protocol.js';

/** @type {Readonly<Record<string, string>>} */
const STATE_OF = Object.freeze({
  [PROGRAM_STATE.idle]: AGENT_STATE.idle,
  [PROGRAM_STATE.working]: AGENT_STATE.working,
  [PROGRAM_STATE.blocked]: AGENT_STATE.needsInput,
  [PROGRAM_STATE.done]: AGENT_STATE.done,
  [PROGRAM_STATE.error]: AGENT_STATE.error,
});

/**
 * How long an error reported with no reason waits for the agent to print it, in milliseconds: the report comes as the
 * agent draws, before the line that says why.
 */
const ERROR_READ_MS = 300;
/** @type {WeakMap<Tab, number>} each terminal's error report waiting for its reason (a later report drops it) */
const errorsWaiting = new WeakMap();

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
 * A program reported its state (OSC 7501). Only its own record counts for the state: one it has for each session sums
 * up in it. A session's record can still name that session (OpenCode's, while it's busy), which is what resumes it.
 * @param {Tab} tab
 * @param {string} data
 */
export function programReported(tab, data) {
  if (tab.replaying || othersSpeak(tab)) return;
  const status = readProgramStatus(data);
  if (!status) return;
  if (status.id !== null) return sessionRecorded(tab, status);
  errorsWaiting.delete(tab);
  // An error with no reason (Copilot's): the reason it prints goes with it, to the notification and the Chat view.
  if (status.state === PROGRAM_STATE.error && !status.message && tab.view?.term) return readReasonFirst(tab, status);
  stateReported(tab, status);
}

/**
 * Reports the error once the agent has printed why, as its message (or with none, when no error line shows).
 * @param {Tab} tab
 * @param {import('./programstatus.js').ProgramStatus} status
 */
function readReasonFirst(tab, status) {
  const waiting = (errorsWaiting.get(tab) ?? 0) + 1;
  errorsWaiting.set(tab, waiting);
  setTimeout(() => {
    if (errorsWaiting.get(tab) !== waiting || othersSpeak(tab) || !tab.view?.term) return;
    errorsWaiting.delete(tab);
    stateReported(tab, { ...status, message: errorOnScreen(tab.view.term) });
  }, ERROR_READ_MS);
}

/**
 * The program's own state, as it reported it.
 * @param {Tab} tab
 * @param {import('./programstatus.js').ProgramStatus} status
 */
function stateReported(tab, status) {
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
  // Its session stays known while the same agent reports: only a record of a session says it.
  const same = before?.kind === status.app;
  tab.agent = {
    state, source: AGENT_SOURCE.program, kind: status.app, reported: status.state, message: status.message, at: now,
    askedAt: askedSince(before, state, now), session: same ? before?.session : undefined, hadTurn: same ? before?.hadTurn : undefined,
  };
  agentReported(tab, !!before);
  agentChanged(tab);
  tellHost(tab);
}

/** What the host was last told of each terminal whose agent has no hooks: which agent, its state and session. */
/** @type {WeakMap<Tab, { kind: string, state: string, session: string | null }>} */
const hostTold = new WeakMap();

/**
 * Tells the host the state and session of an agent that has no hooks (its records name its session: OpenCode), when
 * either changed: the host hears them as it would a hook's, for a team member's turns and the status bar's figures.
 * An agent with hooks tells the host itself.
 * @param {Tab} tab
 */
function tellHost(tab) {
  const agent = tab.agent;
  if (!agent?.kind || !AGENTS[agent.kind]?.status?.recordsSession) return;
  const session = agent.session ?? null;
  const before = hostTold.get(tab);
  if (before?.kind === agent.kind && before.state === agent.state && before.session === session) return;
  hostTold.set(tab, { kind: agent.kind, state: agent.state, session });
  // A session the host hears of first: whatever ran in this terminal before (its own /new, a start after a crash, another
  // agent), this one replaces it (a team member follows it there, as after Claude's /clear).
  const replaced = !!session && before?.session !== session;
  send(PAGE.agentReported, { id: tab.id, agent: agent.kind, session, state: agent.state, replaced });
}

/**
 * A session's own record named it: the terminal's agent works in that session, which has had a turn (it was busy). Only
 * an agent whose records are named so, and only the one that speaks for this terminal.
 * @param {Tab} tab
 * @param {import('./programstatus.js').ProgramStatus} status
 */
function sessionRecorded(tab, status) {
  const agent = tab.agent;
  const id = status.id ?? '';
  const kind = status.app ? AGENTS[status.app]?.status : null;
  if (!agent || !speaksForItself(tab) || !kind?.recordsSession || agent.kind !== status.app) return;
  if (status.state === PROGRAM_STATE.clear || !SESSION_ID.test(id)) return;
  if (agent.session !== id) {
    tab.agent = { ...agent, session: id, hadTurn: true };
    agentChanged(tab);
  }
  // Also a session the terminal knew already (resumed at a start): the host hasn't heard of it yet.
  tellHost(tab);
  if (status.title && kind.untitled && !kind.untitled.test(status.title)) agentNamedTask(tab, status.title);
}

/**
 * The agent that spoke for itself has left the terminal: it said so, its program is gone, or the shell shows its prompt.
 * @param {Tab} tab
 */
export function programLeft(tab) {
  if (!speaksForItself(tab)) return;
  agentLeft(tab);
}

/**
 * The agent's program is gone, whoever reported it: Codex's hooks say nothing as it exits, and Claude Code's last one
 * (SessionEnd) may not come, so without this its terminal would show it working on (the Chat view's mark).
 * @param {Tab} tab
 */
export function agentLeft(tab) {
  if (!tab.agent) return;
  // The host stops following it (a team member's agent ended), also when it crashed without a word.
  if (hostTold.get(tab)?.kind === tab.agent.kind) send(PAGE.agentReported, { id: tab.id, agent: tab.agent.kind, session: null, state: AGENT_STATE.exited, replaced: false });
  hostTold.delete(tab);
  recordReport(tab, { source: tab.agent.source, state: AGENT_STATE.exited });
  tab.agent = null;
  tab.resumingSession = null;
  agentChanged(tab);
}
