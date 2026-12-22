// @ts-check
// Runs what Implement's window starts (js/implementqueue.js has the rules): a job is one start, of one task or several. Its
// tasks start in their order, as many at once as asked for, each in a worktree of its own where it's to have one; one that's
// split or a team's is a team run. Kept with To do, so one that waits for a time or for others goes on after a restart. When a
// limit runs out its agents stop, what they were on waits in Review, and the rest waits for the user.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { state, on, emit, persist, saveNow, newId, EVENTS } from './store.js';
import { AGENT_KIND, FINISH_CHANGES, RUN_STATE, TEAM_ACTION } from './constants.js';
import { showToast, TOAST } from './toasts.js';
import { findTask, updateTask } from './todo.js';
import { findStep, statusOf, tickStep, TASK_STATUS } from './todolist.js';
import { implement, implementPlace, implementPlaceIn, implementing, cantImplement, callOff, onHeld, ALREADY_IMPLEMENTING } from './todoactions.js';
import { onRunLimits } from './todorun.js';
import { pauseWork } from './todoreview.js';
import { toldOf } from './todotold.js';
import { goalFiles } from './todofiles.js';
import { FINISH, RUN } from './todoplan.js';
import { needsTeam, planOfSetup } from './implementsetup.js';
import { teamStartOf } from './implementteam.js';
import { ITEM, hasLimits, isEarly, isGoing, isMissed, isOver, nextOf, ranOut, turnsLeft, waitWords } from './implementqueue.js';
import { teams, startRun, teamAction, runById, runIsDone, goalAsk, goalOfTask, teamRunOn } from './teamstate.js';
import { defaultChoice } from './teamsummary.js';
import { workspaceOfOwner } from './teamstartentry.js';
import { markWorktree } from './worktree.js';
import { agentKind } from './agentkinds.js';
import { isAgentWorking, pressInterrupt } from './agentline.js';
import { costOf } from './cost.js';
import { planLimits } from './plan.js';
import { timeOf } from './teamactivity.js';
import { dropStart } from './terminals.js';

/** @typedef {import('./implementqueue.js').Job} Job */
/** @typedef {import('./implementqueue.js').JobItem} JobItem */

/** How often a job's time and limits are looked at. */
const LOOK_EVERY_MS = 15_000;
/** How long a start may take to show on its task (its folder is kept first) before it's taken for one that didn't happen. */
const SHOWS_WITHIN_MS = 60_000;
const SECOND_MS = 1000;
/** A time of day. @param {number} at */
const clock = at => timeOf(new Date(at).toISOString());
/** What ids of jobs start with. */
const JOB_ID = 'j';

/** @returns {Job[]} */
const jobs = () => state.todo.jobs ?? [];

/** Started here and not on their task yet: by item, when. @type {WeakMap<JobItem, number>} */
const startedAt = new WeakMap();
/** What this Termilly is starting: a start kept from before it isn't, and never got further. @type {WeakSet<JobItem>} */
const startingHere = new WeakSet();
/** Jobs whose next tasks are being started now. @type {Set<string>} */
const pumping = new Set();

/** @param {Job[]} next */
function keepJobs(next) {
  state.todo.jobs = next;
  persist();
}

/** @param {Job} job */
const drop = job => keepJobs(jobs().filter(other => other !== job));

/** The job a task waits or goes in. @param {string} taskId @param {(item: JobItem) => boolean} is */
function jobWith(taskId, is) {
  for (const job of jobs()) {
    const item = job.items.find(i => i.task === taskId && is(i));
    if (item) return { job, item };
  }
  return null;
}

/** Takes tasks out of the jobs they wait in: they're started some other way. @param {readonly string[]} tasks */
function takeOut(tasks) {
  for (const job of jobs()) job.items = job.items.filter(item => item.state !== ITEM.waiting || !tasks.includes(item.task));
  keepJobs(jobs().filter(job => job.items.length));
}

/**
 * Starts a job, or keeps it until its time.
 * @param {Omit<Job, 'id' | 'startedAt' | 'spent' | 'seen'>} what
 * @returns {Promise<string>} why it couldn't start, when none of it did; '' when it's under way
 */
export async function startJob(what) {
  /** @type {Job} */
  const job = { ...what, id: newId(JOB_ID), startedAt: null, spent: { turns: 0, cost: 0 }, seen: {} };
  takeOut(job.items.map(item => item.task));
  keepJobs([...jobs(), job]);
  await pump(job);
  emit(EVENTS.todo);
  if (!job.paused) return '';
  if (isGoing(job)) return '';
  // None of it started: the window that asked says why, and nothing is left waiting.
  drop(job);
  emit(EVENTS.todo);
  return job.paused;
}

/**
 * Starts what of a job goes next, one after another: git makes one worktree at a time. One that can't start pauses the job.
 * @param {Job} job
 */
async function pump(job) {
  if (pumping.has(job.id)) return;
  const next = nextOf(job, Date.now());
  if (!next.length) return;
  pumping.add(job.id);
  job.startedAt ??= Date.now();
  try {
    if (job.together) await startThese(job, next);
    // A limit can run out while one of them starts.
    else for (const item of next) if (!job.paused) await startThese(job, [item]);
  } catch (e) {
    job.paused = /** @type {Error} */ (e).message;
    if (job.items.some(item => item.state !== ITEM.waiting)) showToast({ text: `Implement is paused: ${job.paused}`, state: TOAST.failed });
  } finally {
    pumping.delete(job.id);
    persist();
  }
}

/** Which of a job's limits ran out, in words; '' while none did. @param {Job} job */
const outOf = job => (hasLimits(job) ? ranOut(job, Date.now(), usedOf(job)) : '');

/** @param {Job} job @param {JobItem[]} items */
async function startThese(job, items) {
  const out = outOf(job);
  if (out) throw new Error(out);
  const able = items.filter(item => {
    const task = findTask(item.task)?.task;
    if (task && !task.done && !implementing(task) && !teamRunOn(item.task)) return true;
    item.state = ITEM.over; // gone, done, or somebody else's meanwhile
    return false;
  });
  if (!able.length) {
    if (job.items.length === 1) throw new Error(ALREADY_IMPLEMENTING);
    return;
  }
  for (const item of able) {
    item.state = ITEM.starting;
    startingHere.add(item);
  }
  try {
    if (needsTeam(job.setup, job.together ? able.length : 1)) await startTeam(job, able);
    else await startAgent(job, able[0]);
  } catch (e) {
    for (const item of able) item.state = ITEM.waiting;
    throw e;
  }
  for (const item of able) if (item.state === ITEM.going) startedAt.set(item, Date.now());
}

/** @param {JobItem} item */
function taskOf(item) {
  const found = /** @type {NonNullable<ReturnType<typeof findTask>>} */ (findTask(item.task));
  const sub = item.line === undefined ? undefined : findStep(found.task.details, item.line, item.step ?? '');
  if (item.line !== undefined && !sub) throw new Error('That step isn’t there any more');
  return { ...found, sub };
}

/** A setup with a task's own agent, where it has one. @param {Job} job @param {JobItem} item */
const setupFor = (job, item) => (item.by ? { ...job.setup, by: item.by } : job.setup);

/**
 * One agent on one task, in a worktree made for it or in the folder as it is.
 * @param {Job} job
 * @param {JobItem} item
 */
async function startAgent(job, item) {
  taskOf(item); // a step that's gone needs no worktree
  const setup = setupFor(job, item);
  const worktree = setup.tree ? await worktreeOf(job, item) : null;
  const out = outOf(job);
  if (out) throw new Error(out);
  if (job.paused) {
    item.state = ITEM.waiting; // a limit ran out meanwhile: it goes on in this worktree when it's told to start
    return;
  }
  // As it is now: it can have changed while git made the worktree.
  const { ref, task, sub } = taskOf(item);
  const folder = worktree?.path ?? job.folder;
  const place = implementPlace(ref)?.server ? implementPlace(ref) : implementPlaceIn(ref, folder);
  if (!place) throw new Error(cantImplement(ref) || 'No agent can start here');
  const plan = {
    ...planOfSetup(setup), ...(job.note ? { note: job.note } : {}), ...(job.gets ? { gets: job.gets } : {}),
    ...(setup.finish !== FINISH.leave && worktree ? { ownBranch: item.branch } : {}),
  };
  item.state = ITEM.going; // from here its status says it's taken
  const { started, tab } = implement(ref, task, sub, plan, place);
  if (!started) throw new Error(`${agentKind(plan.by).name} couldn’t start${worktree ? `. The worktree ${worktree.path} was made: git worktree remove takes it away` : ''}`);
  if (tab && worktree) markWorktree(tab, worktree);
}

/** The worktree for a task: made now, or for a start that didn't get further. @param {Job} job @param {JobItem} item */
async function worktreeOf(job, item) {
  if (item.made) return { path: item.made, branch: item.branch };
  const m = await request(PAGE.worktreeCreate, { folder: job.folder, branch: item.branch, base: job.setup.base || undefined });
  if (!m.ok) throw new Error(m.message);
  item.made = m.path;
  return m;
}

/** The goal of a run for one task or step, or for several as one job. @param {Job} job @param {JobItem[]} items */
function goalOf(job, items) {
  const plan = { ...planOfSetup(job.setup), note: job.note, gets: job.gets ?? undefined };
  const told = items.map(item => {
    const { task, sub } = taskOf(item);
    const said = toldOf(task, plan, sub);
    return { more: said.more, text: goalOfTask(sub ? { text: sub.text } : said.task, goalFiles(said.task)) };
  });
  const goals = told.map(t => t.text);
  if (goals.length === 1) return [goals[0], told[0].more.trim()].filter(Boolean).join('\n');
  const { text } = taskOf(items[0]).task;
  return [`${text} and ${goals.length - 1} more:`, ...goals.map((goal, i) => `${i + 1}. ${goal}`), told[0].more.trim()].filter(Boolean).join('\n');
}

/**
 * A team run on one task, or on several together. A step of a task isn't the run's task: the run's plan would take the place of
 * the task's own steps. It's ticked when the run is done.
 * @param {Job} job
 * @param {JobItem[]} items
 */
async function startTeam(job, items) {
  const [first, ...others] = items;
  const { ref, task } = taskOf(first);
  const setup = setupFor(job, first);
  const parts = job.together ? items.map(item => ({ title: taskOf(item).task.text, details: taskOf(item).task.details, by: item.by })) : job.parts;
  const team = teams.list.find(t => t.id === setup.team);
  const { goalToo, ...how } = teamStartOf(setup, parts, { name: agentKind(setup.by.agent).name, team });
  saveNow(); // the host keeps To do lists: it needs these tasks before the plan comes
  const run = await startRun({
    ...how, goal: [goalOf(job, items), goalToo].filter(Boolean).join('\n'), folder: job.folder, workspace: workspaceOfOwner(ref.id), baseBranch: setup.base, branch: first.branch,
    check: setup.check.trim(), show: setup.run === RUN.terminal,
    ...(first.line === undefined ? { todoTask: task.id, todoOwner: ref.id, todoTitle: task.text, alsoTasks: others.map(item => item.task) } : {}),
  });
  if (!run) throw new Error('The team run didn’t start');
  for (const item of items) Object.assign(item, { run, state: ITEM.going });
  const why = job.paused || outOf(job);
  if (why) return pause(job, why); // a limit ran out while it started
  if (job.items.length === items.length) emit(EVENTS.openRun, run);
}

/** Whether what's on an item is through. @param {JobItem} item */
function isThrough(item) {
  const late = Date.now() - (startedAt.get(item) ?? 0) > SHOWS_WITHIN_MS;
  if (item.run) {
    const run = runById(item.run);
    return run ? runIsDone(run) || run.state === RUN_STATE.closed : late;
  }
  const task = findTask(item.task)?.task;
  if (task && statusOf(task) === TASK_STATUS.progress) {
    startedAt.delete(item); // it showed: from here its status alone says when it's through
    return false;
  }
  return !task || late || !startedAt.has(item);
}

/** A run that reached its goal: its pull request, where the setup asks for one, and the step it was for ticked. @param {Job} job @param {JobItem} item */
function runThrough(job, item) {
  const run = item.run ? runById(item.run) : null;
  if (!run || run.state === RUN_STATE.closed) return;
  const found = findTask(item.task);
  if (found && item.line !== undefined) updateTask(found.ref, item.task, { details: tickStep(found.task.details, item.line, item.step) });
  const first = job.items.find(other => other.run === item.run) === item;
  if (!first || job.setup.finish !== FINISH.pr || !goalAsk(run)) return;
  teamAction(run.id, TEAM_ACTION.finish, { finish: { ...defaultChoice(run), changes: FINISH_CHANGES.pullRequest } })
    .catch(e => showToast({ text: `No pull request for ${run.name}: ${e.message}`, state: TOAST.failed }));
}

/** The terminals an item's agents are in. @param {JobItem} item @returns {Tab[]} */
function tabsOf(item) {
  const ids = item.run ? runById(item.run)?.members.map(m => m.pane) ?? [] : [findTask(item.task)?.task.terminal];
  return ids.flatMap(id => (id ? state.tabs.get(id) ?? [] : []));
}

/** Counts what the terminals of a job took so far, by session. @param {Job} job */
function tally(job) {
  for (const tab of job.items.filter(item => item.state === ITEM.going).flatMap(tabsOf)) {
    const usage = tab.claude?.usage;
    if (!usage) continue;
    job.seen[usage.session] = { turns: usage.replies, cost: agentKind(tab.agent?.kind ?? AGENT_KIND.claude).usage?.statusLine ? costOf(tab)?.usd ?? 0 : 0 };
  }
}

/** The most used of the 5-hour limits of a job's agents, in percent; null when none is known. @param {Job} job */
function usedOf(job) {
  const kinds = [job.setup.by, ...job.setup.reviewers, ...job.items.flatMap(item => item.by ?? []), ...job.parts.flatMap(part => part.by ?? [])].map(pick => pick.agent);
  const used = [...new Set(kinds)].flatMap(kind => {
    const five = planLimits(kind, null)?.fiveHour;
    return five && (!five.resetsAt || five.resetsAt * SECOND_MS > Date.now()) ? [five.used] : [];
  });
  return used.length ? Math.max(...used) : null;
}

/** A limit ran out: a job's agents stop where they are, and what of it hasn't started waits. @param {Job} job @param {string} why */
function pause(job, why) {
  job.paused = why;
  const runs = new Set(job.items.flatMap(item => (item.state === ITEM.going && item.run ? [item.run] : [])));
  for (const run of runs) teamAction(run, TEAM_ACTION.closeForNow).catch(e => showToast({ text: `The team run didn’t stop: ${e.message}`, state: TOAST.failed }));
  for (const item of job.items.filter(i => i.state === ITEM.going)) {
    const tabs = tabsOf(item);
    item.state = ITEM.over;
    if (item.run) continue;
    callOff(item.task);
    pauseWork(item.task, why);
    for (const tab of tabs) {
      dropStart(tab); // where it's not even typed yet
      if (isAgentWorking(tab)) void pressInterrupt(tab);
    }
  }
  showToast({ text: `Implement is paused: ${why}`, state: TOAST.failed, stay: true });
}

/** Looks at one job; whether anything about it changed. @param {Job} job */
function lookAt(job) {
  tally(job);
  let changed = false;
  for (const item of job.items.filter(i => i.state === ITEM.going && isThrough(i))) {
    if (item.run) runThrough(job, item);
    item.state = ITEM.over;
    changed = true;
  }
  // Also while a start that failed holds up the rest: what's going has its limits still.
  const why = job.items.some(i => i.state === ITEM.going) ? outOf(job) : '';
  if (why) pause(job, why);
  else if (!job.paused && isMissed(job, Date.now())) job.paused = `it was to start at ${clock(/** @type {number} */ (job.startAt))}`;
  else return changed;
  return true;
}

let looking = false;
let loaded = false;

/** Ready once the terminals, the lists and the teams are there: before that, everything looks like it's gone. */
function ready() {
  if (!teams.loaded || !state.tabs.size) return false;
  if (loaded) return true;
  loaded = true;
  // Being started when Termilly closed: it didn't.
  for (const item of jobs().flatMap(job => job.items)) if (item.state === ITEM.starting && !startingHere.has(item)) item.state = ITEM.waiting;
  return true;
}

/** Looks at every job: what's through, what ran out, and what starts next. */
function look() {
  if (looking || !jobs().length || !ready()) return;
  looking = true;
  let changed = false;
  try {
    for (const job of jobs()) changed = lookAt(job) || changed;
    const over = jobs().filter(job => isOver(job) && !pumping.has(job.id));
    if (over.length) keepJobs(jobs().filter(job => !over.includes(job)));
  } finally {
    looking = false;
  }
  if (changed) {
    persist();
    emit(EVENTS.todo);
  }
  for (const job of jobs()) if (nextOf(job, Date.now()).length && !pumping.has(job.id)) void pump(job).then(() => emit(EVENTS.todo));
}

on(EVENTS.todo, look);
on(EVENTS.teams, look);
setInterval(look, LOOK_EVERY_MS);

onHeld(taskId => !!jobWith(taskId, item => item.state === ITEM.starting || (item.state === ITEM.going && !!item.run)));

onRunLimits({
  turnsLeft: taskId => { const found = jobWith(taskId, item => item.state !== ITEM.waiting); return found ? turnsLeft(found.job) : null; },
  ran: (taskId, result) => {
    const found = result && jobWith(taskId, item => item.state === ITEM.going || item.state === ITEM.starting);
    if (!found) return;
    const { spent } = found.job;
    found.job.spent = { turns: spent.turns + result.turns, cost: spent.cost + (result.costUsd ?? 0) };
    look();
  },
});

/**
 * What a task that waits to be started says, and whether it can be told to start now; null when it doesn't wait.
 * @param {string} taskId
 */
export function waitOf(taskId) {
  const found = jobWith(taskId, item => item.state === ITEM.waiting);
  if (!found) return null;
  const { job, item } = found;
  const now = Date.now();
  return { text: waitWords(job, item, now, clock), held: !!job.paused || isEarly(job, now), others: job.items.filter(i => i.state === ITEM.waiting).length - 1 };
}

/** Start now, on a task that waits: its job goes on, and where a limit stopped it, the limits count from here. @param {string} taskId */
export function startWaiting(taskId) {
  const found = jobWith(taskId, item => item.state === ITEM.waiting);
  if (!found) return;
  const { job } = found;
  if (!isGoing(job)) Object.assign(job, { startedAt: null, spent: { turns: 0, cost: 0 }, seen: {} });
  Object.assign(job, { startAt: null, paused: undefined });
  void pump(job).then(() => emit(EVENTS.todo));
}

/** Don't start, on a task that waits. @param {string} taskId */
export function dontStart(taskId) {
  takeOut([taskId]);
  emit(EVENTS.todo);
}
