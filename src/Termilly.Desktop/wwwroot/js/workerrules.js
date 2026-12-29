// @ts-check
// A worker: an agent that another agent started for part of its job, which reports back by itself (js/workers.js). The
// rules here are plain: when one may start, how it follows its agent, and what its starter is woken with.

import { AGENT_STATE } from './constants.js';
import { STARTED_AGENTS } from './teamagentwords.js';
import { REVIEWED } from './worktreereviewrules.js';
import { withGuides } from './guiderules.js';

/** What a worker's terminal has in its environment: the terminal that started it. Its MCP server offers report_back and ask_parent (Shared/HookMessage.cs). */
export const WORKER_ENV = 'TERMILLY_WORKER';

/** The API's methods for workers (C#: ApiMethods.WorkerStart and the two after it). */
export const WORKER_METHOD = Object.freeze({ start: 'worker_start', report: 'worker_report', ask: 'worker_ask' });

/** Where a worker stands. */
export const WORKER_STATE = Object.freeze({ working: 'working', needsYou: 'needs-you', asked: 'asked', reviewing: 'reviewing', done: 'done', stopped: 'stopped' });

/** Where a worker works: its starter's folder, or a worktree of its own on a new branch. */
export const WHERE = Object.freeze({ here: 'here', worktree: 'worktree' });

/** Where a worker's worktree branches from: its starter's branch, or the one the workspace's worktrees start from. */
export const BRANCH_FROM = Object.freeze({ starter: 'starter', workspace: 'workspace' });

/** What start_worker's review says for no review, even where the workspace asks for one. */
export const REVIEW_OFF = 'none';

/** What a finished review leads to: the card comes to the user, or the notes go back to the worker to fix. */
export const REVIEW_NEXT = Object.freeze({ done: 'done', fix: 'fix', user: 'user' });

/** How often a review's notes go back to a worker by themselves; after that, the user decides. */
const FIX_ROUNDS = 1;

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
export const isLive = state => state === WORKER_STATE.working || state === WORKER_STATE.needsYou || state === WORKER_STATE.asked || state === WORKER_STATE.reviewing;

/**
 * Why a worker can't start, as the asking agent reads it; null when it can.
 * @param {{ agent: string, job: string, prompt: string, where: string, branchFrom?: string, review?: string, installed: string[], live: number, fromWorker: boolean, remote: boolean }} ask
 *   review: the reviewer the agent named (empty: none named)
 */
export function refusal({ agent, job, prompt, where, branchFrom = BRANCH_FROM.starter, review = '', installed, live, fromWorker, remote }) {
  if (fromWorker) return 'A worker can’t start workers. Do it yourself, or say so in report_back.';
  if (remote) return 'Workers start on this computer only, and this terminal works on another one.';
  if (!WORKER_AGENTS.includes(agent)) return `agent is ${WORKER_AGENTS.slice(0, -1).join(', ')} or ${WORKER_AGENTS.at(-1)}.`;
  if (!installed.includes(agent)) return `${agent} isn’t installed on this computer.`;
  if (!job.trim()) return 'Give the worker a name: its job in a few words.';
  if (!prompt.trim()) return 'Give the worker a prompt: all it needs to do the job.';
  if (where !== WHERE.here && where !== WHERE.worktree) return `where is ${WHERE.here} or ${WHERE.worktree}.`;
  if (branchFrom !== BRANCH_FROM.starter && branchFrom !== BRANCH_FROM.workspace) return `branch_from is ${BRANCH_FROM.starter} or ${BRANCH_FROM.workspace}.`;
  const reviewRefused = review && review !== REVIEW_OFF ? reviewRefusal(review, installed, where) : null;
  if (reviewRefused) return reviewRefused;
  if (live >= MOST_WORKERS) return `You have ${MOST_WORKERS} workers at work already. Start another once one reports.`;
  return null;
}

/**
 * Why the reviewer named can't review, or null.
 * @param {string} review
 * @param {string[]} installed
 * @param {string} where
 */
function reviewRefusal(review, installed, where) {
  if (!WORKER_AGENTS.includes(review)) return `review is ${WORKER_AGENTS.join(', ')} or ${REVIEW_OFF}.`;
  if (!installed.includes(review)) return `${review} isn’t installed on this computer.`;
  if (where !== WHERE.worktree) return 'A review reads the worker’s own branch: use where = worktree.';
  return null;
}

/**
 * Who reviews a worker's branch: the agent named in start_worker, else the workspace's choice; none outside a worktree,
 * or when the agent said none.
 * @param {{ asked: string, workspace: string | null | undefined, where: string }} pick
 * @returns {string | null}
 */
export function reviewerFor({ asked, workspace, where }) {
  if (where !== WHERE.worktree || asked === REVIEW_OFF) return null;
  return asked || workspace || null;
}

/**
 * What a finished review leads to: no problems, the card; problems, back to the worker once, then to the user.
 * @param {{ rounds: number, problems: boolean, gone?: boolean }} review rounds: how often notes went back already;
 *   gone: the worker's agent quit meanwhile, so nobody would fix them
 */
export function afterReview({ rounds, problems, gone = false }) {
  if (!problems) return REVIEW_NEXT.done;
  return rounds < FIX_ROUNDS && !gone ? REVIEW_NEXT.fix : REVIEW_NEXT.user;
}

/**
 * A worker sent back to fix its review's notes. Its turn starts afresh: the turn it reported in may end after this.
 * @param {WorkerInfo} w
 * @returns {WorkerInfo}
 */
export const fixRound = w => ({ ...w, state: WORKER_STATE.working, rounds: (w.rounds ?? 0) + 1, report: null, started: false, turnOpen: false });

/**
 * A worker whose agent is gone for good: stopped, unless it had reported and its branch is in review. Then its report
 * still goes on: once the review is over, or, its terminal closed (and the review with it), now.
 * @param {WorkerInfo} w
 * @param {boolean} [closed] its terminal is closed
 * @returns {WorkerInfo}
 */
export function quitInReview(w, closed = false) {
  if (w.state !== WORKER_STATE.reviewing) return stopped(w);
  return closed ? { ...w, state: WORKER_STATE.done } : { ...w, gone: true };
}

/** What a worker is told after its job: how its work gets back (shown locked in Settings › Agents › Guides). */
export const WORKER_BRIEF = 'You are a worker another agent started in Termilly. When you are finished, call the termilly tool report_back with what you did or found: '
  + 'that agent reads only this. If you need its decision first, call ask_parent and end your turn; the answer is typed to you.';

/** What a worker whose branch is reviewed is also told. */
const REVIEWED_BRIEF = ' Commit your work before report_back: another agent reviews your branch first, and its notes may come back to you to fix.';

/** Put before a job that starts with a dash, which the agent's command line would read as an option. */
const JOB_START = 'Your job: ';

/**
 * A worker's first prompt: its job, its guides (Settings › Agents › Guides), then how to report.
 * @param {string} prompt
 * @param {{ reviewed?: boolean, guides?: readonly string[] }} [how] reviewed: its branch is reviewed before its report
 *   goes on
 */
export const workerPrompt = (prompt, { reviewed = false, guides = [] } = {}) =>
  `${withGuides(`${prompt.trim().startsWith('-') ? JOB_START : ''}${prompt.trim()}`, guides)}\n${WORKER_BRIEF}${reviewed ? REVIEWED_BRIEF : ''}`;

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
  // Reported and in review: its agent is quiet until the notes come back (or the card goes to the user).
  if (!isLive(w.state) || w.state === WORKER_STATE.reviewing) return w;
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

/** How a line to a worker's starter begins, and what the worker did (js/workersaid.js reads them back for the chat). */
export const SAID_START = '[Termilly] Your worker ';
export const SAID = Object.freeze({ reports: 'reports', asks: 'asks', stopped: 'stopped without a report' });

/** @param {WorkerName} w */
const named = w => `${SAID_START}${w.agentName} (${w.job}, terminal ${w.pane})`;

/**
 * What a worker's starter is woken with when it reports.
 * @param {WorkerName} w
 * @param {string} report
 * @param {string} [reviewed] what its branch's review found, when it had one
 */
export const reportLine = (w, report, reviewed) => `${named(w)} ${SAID.reports}${reviewed ? ` (${reviewed})` : ''}: ${oneLine(report)}`;

/** The most of a review's open notes a starter is told; the review's terminal has them all. */
const OPEN_NOTES_LENGTH = 1500;

/**
 * What a report says of notes nobody fixed, so its starter doesn't take the branch for ready.
 * @param {string} name the reviewer's short name
 * @param {{ count: number | null, text: string }} notes
 */
export const openNotesLine = (name, { count, text }) =>
  `${name} still has ${count === null ? 'notes' : `${count} note${count === 1 ? '' : 's'}`}, not fixed: ${oneLine(text).slice(0, OPEN_NOTES_LENGTH)}`;

/** How a starter answers a worker's question. @param {string} pane the worker's terminal */
export const answerHow = pane => ` Answer it with send_to_terminal to terminal ${pane}, with enter.`;

/**
 * What a worker's starter is woken with when the worker asks it something.
 * @param {WorkerName} w
 * @param {string} question
 */
export const askLine = (w, question) => `${named(w)} ${SAID.asks}: ${oneLine(question)}${answerHow(w.pane)}`;

/**
 * What a worker's starter is woken with when the worker's turn ended with no report.
 * @param {WorkerName} w
 */
export const stoppedLine = w => `${named(w)} ${SAID.stopped}. read_terminal_output shows where it got to.`;

/**
 * What a worker's starter is told when the user picked a way for the worker's branch on its card.
 * @param {WorkerName} w
 * @param {string} choice the way, as the card names it
 * @param {string} branch
 */
export const routeLine = (w, choice, branch) => `[Termilly] For your worker ${w.agentName} (${w.job}, terminal ${w.pane}) the user picked: ${choice}, for its branch ${branch}. Don't do that yourself.`;

/**
 * What a worker's row says in place of its agent's line, once that agent is quiet; null while it works or asks (its
 * agent's own line says more then).
 * @param {{ state: string, rounds?: number, reviewed?: string | null }} w
 * @param {string} reviewer the reviewer's short name
 */
export function workerLine(w, reviewer) {
  if (w.state === WORKER_STATE.reviewing) return `In review by ${reviewer}`;
  if (w.state === WORKER_STATE.working && (w.rounds ?? 0) > 0) return 'Fixing review notes';
  if (w.state === WORKER_STATE.done) return w.reviewed ? REVIEWED : 'Reported';
  if (w.state === WORKER_STATE.stopped) return 'Stopped without a report';
  return null;
}

/**
 * A workspace's terminals as the sidebar lists them: each with what it started, in their order, and theirs (a
 * worker's reviewer). One whose starter isn't in the list stands on its own. starterOf: who started a terminal.
 * @template {{ id: string, worker?: { parent: string } | null }} T
 * @param {T[]} tabs
 * @param {(t: T) => string | null | undefined} [starterOf]
 * @returns {{ tab: T, workers: T[] }[]}
 */
export function families(tabs, starterOf = t => t.worker?.parent) {
  const byId = new Map(tabs.map(t => [t.id, t]));
  const rootOf = (/** @type {T} */ t) => {
    const seen = new Set([t.id]);
    let at = t;
    for (let up = byId.get(starterOf(at) ?? ''); up && !seen.has(up.id); up = byId.get(starterOf(up) ?? '')) {
      seen.add(up.id);
      at = up;
    }
    return at;
  };
  const roots = new Map(tabs.map(t => [t.id, rootOf(t)]));
  return tabs.filter(t => roots.get(t.id) === t).map(t => ({ tab: t, workers: tabs.filter(c => c !== t && roots.get(c.id) === t) }));
}

/**
 * The same, one row each: a worker right under the agent that started it.
 * @template {{ id: string, worker?: { parent: string } | null }} T
 * @param {T[]} tabs
 * @returns {{ tab: T, child: boolean }[]}
 */
export const nested = tabs => families(tabs).flatMap(f => [{ tab: f.tab, child: false }, ...f.workers.map(w => ({ tab: w, child: true }))]);

/**
 * What a folded agent's row says of its workers: how many (a worker's reviewer isn't one), and whether one waits on
 * the user.
 * @param {{ worker?: { state: string, toCard?: boolean } | null, agent?: { state: string } | null }[]} workers
 */
export const foldOf = workers => ({ count: workers.filter(w => !w.worker?.toCard).length, needsYou: workers.some(w => (w.worker ? w.worker.state === WORKER_STATE.needsYou : w.agent?.state === AGENT_STATE.needsInput)) });
