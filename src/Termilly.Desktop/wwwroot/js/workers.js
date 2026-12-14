// @ts-check
// Workers: an agent hands part of its job to another agent (the MCP server's start_worker) and is woken with the result,
// with no team run. A worker is a terminal of its own, hidden under the agent that started it in the sidebar; it reports
// with report_back or asks with ask_parent, and Termilly types that to its starter. One whose turn ends with neither is
// said to have stopped.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { state, on, emit, newId, wsById, isRemote, installedAgents, runningAgent, EVENTS } from './store.js';
import { newTab, setAsideTab, focusTab, focusedTab } from './panes.js';
import { addApiMethods } from './api.js';
import { commandLine } from './quoting.js';
import { agentKind } from './agentkinds.js';
import { agentWords, agentVariables } from './teamagentwords.js';
import { localProfile } from './teamterminals.js';
import { markWorktree } from './worktree.js';
import { typeToAgent } from './agenttyping.js';
import { PROFILE_ICON } from './constants.js';
import { WORKER_ENV, WORKER_METHOD, WORKER_STATE, WHERE, JOB_LENGTH, isLive, refusal, workerPrompt, branchFor, afterAgent, stopped, reportLine, askLine, stoppedLine } from './workerrules.js';

/** The longest report typed to a starter; the rest is in the worker's terminal. */
const REPORT_LENGTH = 4000;
const CUT = ' (cut here: read_terminal_output has the rest)';
/** What a worktree's branch is keyed with. */
const BRANCH_KEY = 'w';

/**
 * An agent's workers, in the order they started.
 * @param {Tab} parent
 * @returns {(Tab & { worker: WorkerInfo })[]}
 */
export const workersOf = parent => /** @type {(Tab & { worker: WorkerInfo })[]} */ ([...state.tabs.values()].filter(t => t.worker?.parent === parent.id && !t.worker.toCard));

/** @param {Tab & { worker: WorkerInfo }} tab */
const nameOf = tab => ({ agentName: agentKind(tab.worker.agent).short, job: tab.worker.job, pane: tab.id });

/**
 * A worker changed: its row, and its starter's chat.
 * @param {Tab & { worker: WorkerInfo }} tab
 */
function changed(tab) {
  emit(EVENTS.tab, tab);
  const parent = state.tabs.get(tab.worker.parent);
  if (parent) emit(EVENTS.workers, parent);
}

/** Lines for a starter whose agent isn't running now (it ended, or its terminal sleeps): typed once it is. @type {WeakMap<Tab, string[]>} */
const waiting = new WeakMap();

/**
 * Types a line to a worker's starter, now or once its agent runs again; false when its terminal is gone.
 * @param {Tab & { worker: WorkerInfo }} tab
 * @param {string} line
 */
function wake(tab, line) {
  const parent = state.tabs.get(tab.worker.parent);
  if (!parent) return false;
  // A reviewer for the done card: the card reads its report, and its starter's agent isn't asked anything.
  if (tab.worker.toCard) return true;
  if (runningAgent(parent)) typeToAgent(parent, line);
  else waiting.set(parent, [...(waiting.get(parent) ?? []), line]);
  return true;
}

/** A starter's agent runs again: what its workers said meanwhile is typed. @param {Tab} parent */
function typeWaiting(parent) {
  const lines = waiting.get(parent);
  if (!lines?.length || !runningAgent(parent)) return;
  waiting.delete(parent);
  for (const line of lines) typeToAgent(parent, line);
}

/**
 * The folder a worker starts in: its starter's, or a worktree made for it there.
 * @param {string | null} folder
 * @param {string} where
 * @param {string} job
 * @returns {Promise<{ cwd: string | null, worktree: import('./protocol.js').Host_worktreeReply_0 | null }>}
 */
async function placeFor(folder, where, job) {
  if (where !== WHERE.worktree) return { cwd: folder, worktree: null };
  const made = await request(PAGE.worktreeCreate, { folder, branch: branchFor(job, newId(BRANCH_KEY)) });
  if (!made.ok) throw new Error(`The worktree couldn’t be made: ${made.message}`);
  return { cwd: made.path, worktree: made };
}

/**
 * start_worker: opens the worker's terminal, hidden, with its agent started on the job. The keyboard stays where it was.
 * @param {{ agent?: string, name?: string, prompt?: string, where?: string, from?: string | null }} args
 */
async function start({ agent, name, prompt, where, from }) {
  const parent = from ? state.tabs.get(from) : null;
  if (!parent) throw new Error('start_worker works from an agent in one of Termilly’s terminals.');
  const ask = {
    agent: String(agent ?? '').trim().toLowerCase(), job: String(name ?? '').trim().slice(0, JOB_LENGTH), prompt: String(prompt ?? ''), where: String(where ?? WHERE.here),
    installed: installedAgents(), live: workersOf(parent).filter(t => isLive(t.worker.state)).length, fromWorker: !!parent.worker || !!parent.team, remote: isRemote(parent),
  };
  const refused = refusal(ask);
  if (refused) throw new Error(refused);
  const profile = localProfile();
  if (!profile) throw new Error('There’s no shell on this computer to start a worker in.');
  const { cwd, worktree } = await placeFor(parent.cwd ?? parent.startCwd ?? wsById(parent.wsId)?.cwd ?? null, ask.where, ask.job);
  const started = { agent: ask.agent, model: '', readOnly: false, prompt: workerPrompt(ask.prompt), resume: null };
  const words = agentWords(started);
  const inUse = focusedTab();
  const tab = /** @type {Tab & { worker: WorkerInfo }} */ (newTab({
    wsId: parent.wsId, profile: profile.id, cwd, name: `${agentKind(ask.agent).short} · ${ask.job}`,
    command: commandLine(words, profile.shellIcon ?? profile.icon ?? PROFILE_ICON.powerShell), env: { ...agentVariables(started), [WORKER_ENV]: parent.id },
  }));
  tab.worker = { parent: parent.id, agent: ask.agent, job: ask.job, state: WORKER_STATE.working, started: false, turnOpen: false, report: null, question: null };
  // Its starter may read it and type into it (together.js isOpener): that's how it answers a question.
  tab.openedBy = parent.id;
  if (worktree) markWorktree(tab, worktree);
  setAsideTab(tab);
  if (inUse && inUse !== tab) focusTab(inUse);
  changed(tab);
  return {
    id: tab.id, agent: ask.agent, name: ask.job, folder: cwd, ...(worktree ? { branch: worktree.branch } : {}),
    next: 'It reports back by itself: go on with your own work or end your turn. Don’t wait for it or read its terminal meanwhile.',
  };
}

/**
 * The worker a call comes from.
 * @param {string | null | undefined} from
 * @param {string} tool
 */
function workerFrom(from, tool) {
  const tab = from ? state.tabs.get(from) : null;
  if (!tab?.worker) throw new Error(`${tool} is for a worker another agent started, and this terminal isn’t one (any more). Tell the user what you have instead.`);
  return /** @type {Tab & { worker: WorkerInfo }} */ (tab);
}

/**
 * report_back: the worker is done, and its starter is woken with what it says.
 * @param {{ summary?: string, from?: string | null }} args
 */
function report({ summary, from }) {
  const tab = workerFrom(from, 'report_back');
  const said = String(summary ?? '').trim();
  if (!said) throw new Error('Say what you did or found, in summary.');
  // A review for the done card is kept whole: its verdict comes last.
  const text = said.length > REPORT_LENGTH && !tab.worker.toCard ? `${said.slice(0, REPORT_LENGTH)}${CUT}` : said;
  tab.worker = { ...tab.worker, state: WORKER_STATE.done, report: text, question: null };
  const heard = wake(tab, reportLine(nameOf(tab), text));
  changed(tab);
  if (tab.worker.toCard) return { reported: heard, next: 'End your turn: the user has your review.' };
  return { reported: heard, next: heard ? 'End your turn: the agent that started you has your report.' : 'The agent that started you is gone, so nobody read this. End your turn; the user finds your work in this terminal.' };
}

/**
 * ask_parent: the worker waits for its starter's answer, which is typed into it.
 * @param {{ question?: string, from?: string | null }} args
 */
function askParent({ question, from }) {
  const tab = workerFrom(from, 'ask_parent');
  const asked = String(question ?? '').trim();
  if (tab.worker.toCard) throw new Error('Nobody answers questions in this review. Decide as well as you can and say so in report_back.');
  if (!asked) throw new Error('Say what you need decided, in question.');
  if (!state.tabs.has(tab.worker.parent)) throw new Error('The agent that started you is gone. Decide as well as you can and say so in report_back, or ask the user with notify_user.');
  tab.worker = { ...tab.worker, state: WORKER_STATE.asked, started: true, turnOpen: true, question: asked };
  wake(tab, askLine(nameOf(tab), asked));
  changed(tab);
  return { asked: true, next: 'End your turn now. The answer is typed to you as your next prompt.' };
}

/**
 * A worker follows its agent; one that stops with no report has its starter told.
 * @param {Tab} tab
 * @param {string | null | undefined} agentState
 */
function follow(tab, agentState) {
  if (!tab.worker) return;
  const worker = /** @type {Tab & { worker: WorkerInfo }} */ (tab);
  const before = worker.worker;
  const after = afterAgent(before, agentState);
  if (after === before) return;
  worker.worker = after.state === WORKER_STATE.working ? { ...after, question: null } : after;
  if (after.state === WORKER_STATE.stopped) wake(worker, stoppedLine(nameOf(worker)));
  changed(worker);
}

/**
 * A worker's agent is gone for good (its terminal closed, or its command ended) while it was still at it, even before
 * its first turn or with a question open: its starter would wait for ever.
 * @param {Tab} tab
 */
function ended(tab) {
  if (!tab.worker || !isLive(tab.worker.state)) return;
  const worker = /** @type {Tab & { worker: WorkerInfo }} */ (tab);
  worker.worker = stopped(worker.worker);
  wake(worker, stoppedLine(nameOf(worker)));
  changed(worker);
}

on(EVENTS.agent, (/** @type {Tab | undefined} */ tab) => {
  if (tab?.worker) follow(tab, tab.agent?.state);
  if (tab) typeWaiting(tab);
});
on(EVENTS.tabClosed, ended);
// The command that started its agent ended: the agent quit, crashed or never started.
on(EVENTS.commandEnding, (/** @type {{ tab: Tab }} */ { tab }) => ended(tab));

addApiMethods({ [WORKER_METHOD.start]: start, [WORKER_METHOD.report]: report, [WORKER_METHOD.ask]: askParent });
