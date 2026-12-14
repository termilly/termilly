// @ts-check
// A worker: an agent that another agent started for part of its job, which reports back by itself (js/workers.js). The
// rules here are plain: when one may start, how it follows its agent, and what its starter is woken with.

import { AGENT_STATE } from './constants.js';
import { STARTED_AGENTS } from './teamagentwords.js';

/** What a worker's terminal has in its environment: the terminal that started it. Its MCP server offers report_back and ask_parent (Shared/HookMessage.cs). */
export const WORKER_ENV = 'TERMILLY_WORKER';

/** The API's methods for workers (C#: ApiMethods.WorkerStart and the two after it). */
export const WORKER_METHOD = Object.freeze({ start: 'worker_start', report: 'worker_report', ask: 'worker_ask' });

/** Where a worker stands. */
export const WORKER_STATE = Object.freeze({ working: 'working', needsYou: 'needs-you', asked: 'asked', done: 'done', stopped: 'stopped' });

/** Where a worker works: its starter's folder, or a worktree of its own on a new branch. */
export const WHERE = Object.freeze({ here: 'here', worktree: 'worktree' });

/** The agents that can be workers. */
export const WORKER_AGENTS = STARTED_AGENTS;

/** How many workers one agent has at a time. */
export const MOST_WORKERS = 4;

/** The longest job name, as a terminal's name is. */
export const JOB_LENGTH = 60;

/** A worktree's branch starts with this. */
const BRANCH_START = 'worker/';
const BRANCH_WORDS = 40;

/**
 * Still at it: not yet reported, and not stopped.
 * @param {string} state
 */
export const isLive = state => state === WORKER_STATE.working || state === WORKER_STATE.needsYou || state === WORKER_STATE.asked;

/**
 * Why a worker can't start, as the asking agent reads it; null when it can.
 * @param {{ agent: string, job: string, prompt: string, where: string, installed: string[], live: number, fromWorker: boolean, remote: boolean }} ask
 */
export function refusal({ agent, job, prompt, where, installed, live, fromWorker, remote }) {
  if (fromWorker) return 'A worker can’t start workers. Do it yourself, or say so in report_back.';
  if (remote) return 'Workers start on this computer only, and this terminal works on another one.';
  if (!WORKER_AGENTS.includes(agent)) return `agent is ${WORKER_AGENTS.slice(0, -1).join(', ')} or ${WORKER_AGENTS.at(-1)}.`;
  if (!installed.includes(agent)) return `${agent} isn’t installed on this computer.`;
  if (!job.trim()) return 'Give the worker a name: its job in a few words.';
  if (!prompt.trim()) return 'Give the worker a prompt: all it needs to do the job.';
  if (where !== WHERE.here && where !== WHERE.worktree) return `where is ${WHERE.here} or ${WHERE.worktree}.`;
  if (live >= MOST_WORKERS) return `You have ${MOST_WORKERS} workers at work already. Start another once one reports.`;
  return null;
}

/** What a worker is told after its job: how its work gets back. */
const BRIEF = 'You are a worker another agent started in Termilly. When you are finished, call the termilly tool report_back with what you did or found: '
  + 'that agent reads only this. If you need its decision first, call ask_parent and end your turn; the answer is typed to you.';

/** Put before a job that starts with a dash, which the agent's command line would read as an option. */
const JOB_START = 'Your job: ';

/**
 * A worker's first prompt: its job, then how to report.
 * @param {string} prompt
 */
export const workerPrompt = prompt => `${prompt.trim().startsWith('-') ? JOB_START : ''}${prompt.trim()}\n${BRIEF}`;

/**
 * The branch of a worker's worktree: its job in plain letters, and its terminal, so two never share one.
 * @param {string} job
 * @param {string} pane
 */
export function branchFor(job, pane) {
  const words = job.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, BRANCH_WORDS).replace(/-+$/, '');
  return `${BRANCH_START}${words ? `${words}-` : ''}${pane}`;
}

/** The agent's states that end a turn. */
const TURN_OVER = new Set(/** @type {string[]} */ ([AGENT_STATE.idle, AGENT_STATE.done, AGENT_STATE.error, AGENT_STATE.exited]));

/**
 * A worker after its agent changed state. One that reported or stopped stays so. A turn that ends with no report and no
 * question means it stopped; before its first turn it's only starting. One that asked waits through the end of the turn
 * that asked, and works again when a new turn starts (its answer was typed); its agent gone, it can't be answered.
 * @template {{ state: string, started: boolean, turnOpen: boolean }} W
 * @param {W} w
 * @param {string | null | undefined} agentState
 * @returns {W}
 */
export function afterAgent(w, agentState) {
  if (!isLive(w.state)) return w;
  if (agentState === AGENT_STATE.working || agentState === AGENT_STATE.needsInput) {
    if (w.state === WORKER_STATE.asked && w.turnOpen) return w;
    return { ...w, state: agentState === AGENT_STATE.needsInput ? WORKER_STATE.needsYou : WORKER_STATE.working, started: true, turnOpen: true };
  }
  if (!TURN_OVER.has(agentState ?? '') || !w.started) return w;
  if (w.state === WORKER_STATE.asked && agentState !== AGENT_STATE.exited) return { ...w, turnOpen: false };
  return stopped(w);
}

/**
 * A worker that ended with no report.
 * @template {{ state: string, turnOpen: boolean }} W
 * @param {W} w
 * @returns {W}
 */
export const stopped = w => ({ ...w, state: WORKER_STATE.stopped, turnOpen: false });

/** Typed into an agent on one line: a line break there would send it early. @param {string} text */
const oneLine = text => text.trim().replace(/\s*\r?\n\s*/g, ' ');

/** @typedef {{ agentName: string, job: string, pane: string }} WorkerName */

/** @param {WorkerName} w */
const named = w => `[Termilly] Your worker ${w.agentName} (${w.job}, terminal ${w.pane})`;

/**
 * What a worker's starter is woken with when it reports.
 * @param {WorkerName} w
 * @param {string} report
 */
export const reportLine = (w, report) => `${named(w)} reports: ${oneLine(report)}`;

/**
 * What a worker's starter is woken with when the worker asks it something.
 * @param {WorkerName} w
 * @param {string} question
 */
export const askLine = (w, question) => `${named(w)} asks: ${oneLine(question)} Answer it with send_to_terminal to terminal ${w.pane}, with enter.`;

/**
 * What a worker's starter is woken with when the worker's turn ended with no report.
 * @param {WorkerName} w
 */
export const stoppedLine = w => `${named(w)} stopped without a report. read_terminal_output shows where it got to.`;

/**
 * A workspace's terminals as the sidebar lists them: each worker right under the agent that started it, in their order;
 * one whose starter isn't in the list stays where it was.
 * @template {{ id: string, worker?: { parent: string } | null }} T
 * @param {T[]} tabs
 * @returns {{ tab: T, child: boolean }[]}
 */
export function nested(tabs) {
  const ids = new Set(tabs.map(t => t.id));
  const isChild = (/** @type {T} */ t) => !!t.worker && ids.has(t.worker.parent) && t.worker.parent !== t.id;
  return tabs.filter(t => !isChild(t)).flatMap(t => [{ tab: t, child: false }, ...tabs.filter(c => isChild(c) && c.worker?.parent === t.id).map(c => ({ tab: c, child: true }))]);
}
