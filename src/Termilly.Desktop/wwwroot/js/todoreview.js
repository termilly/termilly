// @ts-check
// Implement, from start to Review: the agent picked does the task's work (silently, js/todorun.js, or in a terminal,
// js/todoactions.js), then the agents picked to review it read what it did, each silently and changing nothing. What they find
// goes back to the agent that did the work, which fixes it, and they look again, for as many rounds as the plan allows
// (js/todoplan.js). A silent agent fixes in the session it did the work in, so it still knows what it did and why (should that
// session not open again, in a new one, told what was found); a reviewer starts anew each round, to look with fresh eyes. The task stays In progress all that time, its row saying who has it now, and reaches the user's Review with
// the reviewers' verdict and what each one said. With nobody reviewing, the work's reply goes straight to Review, as before.

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { state, runningAgent } from './store.js';
import { AGENT_STATE } from './constants.js';
import { agentKind } from './agentkinds.js';
import { beforeEnter } from './api.js';
import { showToast, TOAST } from './toasts.js';
import { alertReview, alertTask } from './notify.js';
import { findTask, setStatus, updateTask, workedIn } from './todo.js';
import { silentPrompt, detailLines, findStep, tickStep, statusOf, filesWords, TASK_STATUS, FINISH_LAST, SAY_WHAT } from './todolist.js';
import { pathsFor, readsFor } from './todofiles.js';
import { runHidden, onRunEnded, stopRun, ROLE } from './todorun.js';
import { STAGE, RUN, FINISH, reviewPrompt, fixPrompt, checkFixPrompt, sendBackPrompt, readReview, crewOf, goesOn, commits } from './todoplan.js';
import { toldOf } from './todotold.js';
import { startCheck } from './todocheck.js';
import { finishWork } from './todofinish.js';

/** @typedef {import('./todo.js').ListRef} ListRef */
/** @typedef {import('./todoplan.js').ImplementPlan} ImplementPlan */
/** @typedef {import('./todoplan.js').AgentReview} AgentReview */
/** @typedef {import('./todorun.js').RunPlace} RunPlace */

/**
 * A task on its way through Implement with reviewers.
 * @typedef {object} Loop
 * @property {string} taskId
 * @property {number} [line] the sub-item's line, when Implement is on one
 * @property {string} [step] its words, as lines move
 * @property {ImplementPlan} plan
 * @property {RunPlace} place
 * @property {string | null} terminal the terminal the work is done in, or null when it's silent
 * @property {number} round the review round going, from 1; 0 before the first
 * @property {string} reply what the agent that does the work said last
 * @property {string} by who did the work, as Review names it
 * @property {AgentReview[]} reviews this round's reviews so far
 * @property {AgentReview[]} before what the round before found
 * @property {Set<string>} waiting this round's reviews still running, by run
 * @property {{ round: number, found: number }[]} earlier the rounds that found something, and how much
 * @property {string | null} session the silent agent's session, which its fix goes on from; null in a terminal, or unknown
 * @property {AgentReview[]} open the findings last handed back, should the fix have to start again
 * @property {string | null} [checking] the check going now, by run
 * @property {string} [lastAsk] what the fix going now was asked, when that was the check's output
 * @property {number} [checks] how many times in a row the check failed
 * @property {{ words: string, files: string } | null} [asked] what the user sent it back with, until its work is looked at again
 */

/**
 * The tasks on their way, by task.
 * @type {Map<string, Loop>}
 */
const loops = new Map();

/** Who a silent run's reply is from, in Review. @param {string} kind */
export const silentBy = kind => `${agentKind(kind).name}, silently`;

/**
 * A task's row line for a prompt: its text, or the step of it Implement is on, what its details say, and what the user added.
 * @param {TodoTask} task
 * @param {ImplementPlan} plan
 * @param {{ line?: number, step?: string }} [on] the step, as it was when it started
 */
function taskWords(task, plan, on) {
  const lines = detailLines(task.details);
  const added = plan.note?.trim() ? `. Also asked: ${plan.note.trim()}` : '';
  const step = on?.line === undefined ? null : findStep(task.details, on.line, on.step ?? '');
  if (step) return `${step.text} (a step of '${task.text}')${added}`;
  const notes = lines.filter(l => !l.sub).map(l => l.text).join(' ').trim();
  return `${notes ? `${task.text}. Details: ${notes}` : task.text}${added}`;
}

/**
 * The loop's task, while it's still on its way: In progress with its plan (taking it off In progress by hand drops the plan).
 * @param {Loop} loop
 */
function live(loop) {
  const found = findTask(loop.taskId);
  if (found && statusOf(found.task) === TASK_STATUS.progress && found.task.plan) return found;
  loops.delete(loop.taskId);
  return null;
}

/**
 * Starts a loop for a task whose work has just begun, when something follows it: a check, reviewers, a commit.
 * @param {TodoTask} task
 * @param {ImplementPlan} plan
 * @param {RunPlace} place
 * @param {{ line?: number, step?: string, terminal?: string | null }} [where]
 */
export function watchWork(task, plan, place, { line, step, terminal = null } = {}) {
  loops.delete(task.id);
  if (!goesOn(plan)) return;
  loops.set(task.id, { taskId: task.id, line, step, plan, place, terminal, round: 0, reply: '', by: '', reviews: [], before: [], waiting: new Set(), earlier: [], session: null, open: [] });
}

/**
 * Starts the agent of a plan silently on a task, or one of its sub-items.
 * @param {ListRef} ref
 * @param {TodoTask} task
 * @param {import('./todolist.js').DetailLine | undefined} sub
 * @param {ImplementPlan} plan
 * @param {RunPlace} place
 */
export function implementSilently(ref, task, sub, plan, place) {
  // Its session is kept, for a fix or what the user sends it back with to go on from.
  const { task: told, more } = toldOf(task, plan, sub);
  const run = runHidden({
    taskId: task.id, line: sub?.at, step: sub?.text, role: ROLE.work, kind: plan.by, place, prompt: silentPrompt(told, sub, pathsFor(told, place), more), keep: true, reads: readsFor(told, place),
    model: plan.model, effort: plan.effort, allow: plan.allow,
  });
  watchWork(task, plan, place, { line: sub?.at, step: sub?.text });
  setStatus(ref, task.id, TASK_STATUS.progress, { run, plan, stage: { what: STAGE.working, round: 0 }, workedIn: workedIn(place) });
}

/**
 * The work on a task is done, as its agent in a terminal says (its finish_task, or its turn's end on an SSH host). With
 * reviewers, they get it now and the task stays In progress.
 * @param {TodoTask} task
 * @param {string} summary what the agent said it did
 * @param {string} by who, as Review names it
 * @param {boolean} [partial] it finished a step and others are left
 * @returns {boolean} whether reviewers took it; false: it's the caller's to put in Review
 */
export function workDone(task, summary, by, partial = false) {
  const loop = loops.get(task.id);
  if (!loop || !live(loop)) return false;
  // One step of a task Implement is on as a whole: its review waits for the rest.
  if (partial && loop.line === undefined) return false;
  // Sent back by the user with nobody to review it: it goes straight back to them.
  if (!goesOn(loop.plan)) {
    loops.delete(task.id);
    return false;
  }
  // Said again while its check or review is still going: the one under way stands.
  if (loop.waiting.size || loop.checking) return true;
  loop.reply = summary;
  loop.by = by;
  workOver(loop);
  return true;
}

/**
 * The work, or a fix, is over: its check runs, then its reviewers read it, and with neither it's the user's.
 * @param {Loop} loop
 */
function workOver(loop) {
  if (loop.plan.check) void checkWork(loop, loop.plan.check);
  else reviewWork(loop);
}

/** @param {Loop} loop */
function reviewWork(loop) {
  if (crewOf(loop.plan).length) startReviews(loop);
  else toReview(loop, true);
}

/**
 * Runs the plan's check on the work. Failed, what it printed goes back to the agent, for as many times in a row as the plan has
 * rounds; then it's the user's.
 * @param {Loop} loop
 * @param {string} command
 */
async function checkWork(loop, command) {
  const found = live(loop);
  if (!found) return;
  const check = startCheck(loop.place, command);
  loop.checking = check.id;
  setStatus(found.ref, loop.taskId, TASK_STATUS.progress, {
    terminal: loop.terminal ?? undefined, run: check.id, plan: loop.plan, stage: { what: STAGE.checking, round: loop.round },
  });
  const { passed, stopped, output } = await check.done;
  // Taken off In progress meanwhile, or started again: this check is nobody's any more.
  if (loops.get(loop.taskId) !== loop || loop.checking !== check.id || !live(loop)) return;
  loop.checking = null;
  if (stopped) return backToOpen(loop.taskId, { result: null, stopped, why: 'It was stopped.' });
  if (passed) {
    loop.checks = 0;
    return reviewWork(loop);
  }
  loop.checks = (loop.checks ?? 0) + 1;
  if (loop.checks > loop.plan.rounds || !fixCheck(loop, command, output)) toReview(loop, false, `The check failed: ${command}`);
}

/**
 * What the check printed goes back to the agent that did the work, in its terminal or as a new silent run.
 * @param {Loop} loop
 * @param {string} command
 * @param {string} output
 * @returns {boolean} whether it could be handed back
 */
function fixCheck(loop, command, output) {
  const found = live(loop);
  if (!found) return true;
  const stage = { what: STAGE.fixing, round: loop.round, check: true };
  const words = taskWords(found.task, loop.plan, loop);
  if (!loop.terminal) {
    fixSilently(loop, found, stage, checkFixPrompt(words, command, output, ''));
    return true;
  }
  const tab = state.tabs.get(loop.terminal);
  if (!tab || !runningAgent(tab)) return false;
  void typeTo(tab, checkFixPrompt(words, command, output, finishAgain(found.task)));
  setStatus(found.ref, loop.taskId, TASK_STATUS.progress, { terminal: loop.terminal, plan: loop.plan, stage });
  return true;
}

/** How an agent in a terminal says a fix is done. @param {TodoTask} task */
const finishAgain = task => ` When you finish, call the termilly MCP tool finish_task with task ${task.id} and a one-line summary again.${FINISH_LAST}`;

/**
 * What a round's reviewers are asked: what the user sent the work back with, and the task's files, are part of what it has to do.
 * @param {Loop} loop
 * @param {TodoTask} task
 * @param {string} [focus] what this reviewer looks at first
 * @param {string} [rules] what it was told as the team member it is
 */
function promptForReview(loop, task, focus, rules) {
  const asked = loop.asked ? `. The user sent it back, saying: ${loop.asked.words}` : '';
  const files = filesWords(pathsFor(task, loop.place));
  return reviewPrompt(`${taskWords(task, loop.plan, loop)}${asked}${files}`, agentKind(loop.plan.by).name, loop.reply, loop.before, focus, rules);
}

/** What each reviewer going now was to look at first, by its run. @type {Map<string, string>} */
const focuses = new Map();

/**
 * A review round: every reviewer reads the work at the same time, each on its own.
 * @param {Loop} loop
 */
function startReviews(loop) {
  const found = live(loop);
  if (!found) return;
  loop.round += 1;
  loop.before = loop.reviews.filter(r => !r.agrees);
  loop.reviews = [];
  for (const { agent, model, effort, focus, rules } of crewOf(loop.plan)) {
    const prompt = promptForReview(loop, found.task, focus, rules);
    const run = runHidden({ taskId: loop.taskId, line: loop.line, step: loop.step, role: ROLE.review, kind: agent, place: loop.place, prompt, reads: readsFor(found.task, loop.place), model, effort });
    loop.waiting.add(run);
    if (focus) focuses.set(run, focus);
  }
  loop.asked = null;
  setStatus(found.ref, loop.taskId, TASK_STATUS.progress, {
    terminal: loop.terminal ?? undefined, run: [...loop.waiting][0], plan: loop.plan, stage: { what: STAGE.reviewing, round: loop.round },
  });
}

/**
 * The work is through: it's committed where the plan says so and its reviewers agreed, then waits for the user.
 * @param {Loop} loop
 * @param {boolean} agreed
 * @param {string} [note] what's said besides the agent's reply
 */
function toReview(loop, agreed, note = '') {
  const found = live(loop);
  if (!found || !commits(loop.plan)) return handOver(loop, agreed, note);
  if (!agreed) return handOver(loop, agreed, [note, `Not committed${loop.plan.finish === FINISH.pr ? ', and no pull request' : ''}: there are points still open.`].filter(Boolean).join('\n'));
  void finishWork(found.task, loop.plan, loop.place.folder, loop.reply).then(done => {
    if (loops.get(loop.taskId) === loop) handOver(loop, agreed, done);
  });
}

/**
 * The task waits for the user, with the reviewers' verdict.
 * @param {Loop} loop
 * @param {boolean} agreed
 * @param {string} note
 */
function handOver(loop, agreed, note) {
  const found = live(loop);
  loops.delete(loop.taskId);
  if (!found) return;
  const { ref, task } = found;
  const review = {
    summary: [loop.reply, note].filter(Boolean).join('\n\n'), by: loop.by, kind: loop.plan.by, reviews: loop.reviews, rounds: loop.round, earlier: loop.earlier, agreed,
    terminal: loop.terminal ?? undefined, session: loop.session ?? undefined,
  };
  setStatus(ref, task.id, TASK_STATUS.review, { plan: loop.plan, review });
  const tab = loop.terminal ? state.tabs.get(loop.terminal) ?? null : null;
  alertReview(task, loop.reply.split(/\r?\n/)[0] ?? '', tab);
  showToast({ text: `“${task.text}” waits for review`, state: TOAST.done });
}

/**
 * Types a prompt into the terminal of the agent that does the work, and sends it.
 * @param {Tab} tab
 * @param {string} prompt
 */
async function typeTo(tab, prompt) {
  send(PAGE.input, { id: tab.id, data: `\x1b[200~${prompt.replace(/\s*\r?\n\s*/g, ' ')}\x1b[201~` });
  await beforeEnter(tab);
  send(PAGE.input, { id: tab.id, data: '\r' });
}

/**
 * What a review found goes back to the agent that did the work: typed into its terminal, or as a new silent run.
 * @param {Loop} loop
 * @param {AgentReview[]} open the reviews that found something
 * @returns {boolean} whether it could be handed back
 */
function startFix(loop, open) {
  const found = live(loop);
  if (!found) return true;
  const found_ = open.reduce((sum, r) => sum + (r.count ?? 0), 0);
  const stage = { what: STAGE.fixing, round: loop.round + 1, count: found_ || null };
  const words = taskWords(found.task, loop.plan, loop);
  if (loop.terminal) {
    const tab = state.tabs.get(loop.terminal);
    if (!tab || !runningAgent(tab)) return false;
    loop.earlier.push({ round: loop.round, found: found_ });
    void typeTo(tab, fixPrompt(words, open, finishAgain(found.task)));
    setStatus(found.ref, loop.taskId, TASK_STATUS.progress, { terminal: loop.terminal, plan: loop.plan, stage });
    return true;
  }
  loop.earlier.push({ round: loop.round, found: found_ });
  loop.open = open;
  fixSilently(loop, found, stage);
  return true;
}

/**
 * The agent that did the work silently fixes what was found: in the session it worked in, where that's known, else in a new one.
 * @param {Loop} loop
 * @param {{ ref: ListRef, task: TodoTask }} found
 * @param {TodoTask['stage']} stage
 * @param {string} [asks] what it's asked, when that isn't the reviewers' findings or the user's words
 */
function fixSilently(loop, found, stage, asks) {
  const words = taskWords(found.task, loop.plan, loop);
  const prompt = asks ?? (loop.asked ? sendBackPrompt(words, loop.asked, loop.session ? null : loop.reply, '') : fixPrompt(words, loop.open, ''));
  loop.lastAsk = asks;
  const run = runHidden({
    taskId: loop.taskId, line: loop.line, step: loop.step, role: ROLE.fix, kind: loop.plan.by, place: loop.place, prompt, keep: true, resume: loop.session, reads: readsFor(found.task, loop.place),
    model: loop.plan.model, effort: loop.plan.effort, allow: loop.plan.allow,
  });
  setStatus(found.ref, loop.taskId, TASK_STATUS.progress, { run, plan: loop.plan, stage, sentBack: !!loop.asked && !asks });
}

/**
 * Every reviewer of a round has answered: they agree, or what they found goes back while rounds are left.
 * @param {Loop} loop
 */
function roundOver(loop) {
  const open = loop.reviews.filter(r => !r.agrees);
  if (!open.length || (loop.plan.oneIsEnough && open.length < loop.reviews.length)) toReview(loop, true);
  else if (loop.round >= loop.plan.rounds || !startFix(loop, open)) toReview(loop, false);
}

/**
 * A task whose agents were stopped, or whose work gave nothing, is Open again, and the user is told why.
 * @param {string} taskId
 * @param {import('./todorun.js').RunOutcome} outcome
 */
function backToOpen(taskId, outcome) {
  const loop = loops.get(taskId);
  loops.delete(taskId);
  const found = findTask(taskId);
  if (!found || statusOf(found.task) !== TASK_STATUS.progress) return;
  // A terminal's agent is still there to go on with: only its review ends.
  if (loop?.terminal && outcome.stopped) {
    setStatus(found.ref, taskId, TASK_STATUS.progress, { terminal: loop.terminal });
    showToast({ text: `The review of “${found.task.text}” was stopped`, state: TOAST.done });
    return;
  }
  setStatus(found.ref, taskId, TASK_STATUS.open);
  showToast({ text: `“${found.task.text}” is open again. ${outcome.why}`, state: outcome.stopped ? TOAST.done : TOAST.failed });
  if (!outcome.stopped) alertTask(found.task, AGENT_STATE.error, outcome.why);
}

/**
 * The work's silent run, or a fix's, ended: its reply goes to the reviewers, or with none, to Review.
 * @param {string} id
 * @param {import('./todorun.js').HiddenRun} run
 * @param {import('./todorun.js').RunOutcome} outcome
 */
function workEnded(id, run, outcome) {
  const found = findTask(run.taskId);
  if (!found || found.task.run !== id) return;
  const { result } = outcome;
  const loop = loops.get(run.taskId);
  // Refused a tool, it still did what it could: that goes on, saying what it wasn't let do.
  if (!result || result.errored) {
    // Its session wouldn't open again (cleared, or the agent's files moved): the fix starts over in a new one.
    if (run.role === ROLE.fix && run.resumed && loop && !outcome.stopped) {
      loop.session = null;
      fixSilently(loop, found, found.task.stage, loop.lastAsk);
    }
    // A fix that gave nothing leaves the work as the reviewers last saw it: that's the user's to judge.
    else if (run.role === ROLE.fix && loop && !outcome.stopped) {
      if (loop.asked) showToast({ text: `“${found.task.text}” couldn’t go on. ${outcome.why}`, state: TOAST.failed });
      toReview(loop, false);
    } else backToOpen(run.taskId, outcome);
    return;
  }
  const summary = [result.reply.trim(), result.failed ? result.why : ''].filter(Boolean).join('\n\n');
  if (run.line !== undefined) updateTask(found.ref, found.task.id, { details: tickStep(found.task.details, run.line, run.step) });
  if (loop && goesOn(loop.plan)) {
    loop.reply = summary;
    loop.by = silentBy(run.kind);
    loop.session = result.session ?? loop.session;
    workOver(loop);
    return;
  }
  loops.delete(run.taskId);
  setStatus(found.ref, found.task.id, TASK_STATUS.review, { plan: found.task.plan, review: { summary, by: silentBy(run.kind), kind: run.kind, session: result.session ?? undefined } });
  alertReview(found.task, summary.split(/\r?\n/)[0] ?? '', null);
  showToast({ text: `“${found.task.text}” waits for review`, state: TOAST.done });
}

/**
 * A limit of the user's ran out (js/implementjobs.js): what works on the task silently stops, and it waits in Review as it is.
 * Its terminal stays, so Send back goes on there.
 * @param {string} taskId
 * @param {string} why
 * @returns {boolean} whether something was at work on it
 */
export function pauseWork(taskId, why) {
  const found = findTask(taskId);
  if (!found || statusOf(found.task) !== TASK_STATUS.progress) return false;
  const { ref, task } = found;
  const loop = loops.get(taskId);
  loops.delete(taskId);
  const kind = task.plan?.by;
  const summary = [loop?.reply, `Paused: ${why}.`].filter(Boolean).join('\n\n');
  // Out of Progress first: the run's end then finds nothing to go on with, or to put back to Open.
  setStatus(ref, taskId, TASK_STATUS.review, {
    plan: task.plan, review: { summary, by: loop?.by || agentKind(kind).name, kind, terminal: task.terminal, session: loop?.session ?? undefined },
  });
  stopRun(task);
  alertReview(task, `Paused: ${why}`, task.terminal ? state.tabs.get(task.terminal) ?? null : null);
  return true;
}

/** Ends the reviews still going: they have nothing more to say. @param {Loop} loop */
function stopReviews(loop) {
  for (const runId of loop.waiting) {
    focuses.delete(runId);
    send(PAGE.scheduleStop, { runId });
  }
  loop.waiting.clear();
}

/**
 * A reviewer's run ended: its review is kept, and with the round's last one, the round is over.
 * @param {string} id
 * @param {import('./todorun.js').HiddenRun} run
 * @param {import('./todorun.js').RunOutcome} outcome
 */
function reviewEnded(id, run, outcome) {
  const loop = loops.get(run.taskId);
  if (!loop || !loop.waiting.has(id)) return;
  if (outcome.stopped) {
    backToOpen(run.taskId, outcome);
    return;
  }
  loop.waiting.delete(id);
  const { result } = outcome;
  const focus = focuses.get(id);
  focuses.delete(id);
  loop.reviews.push({ ...(result && !result.errored
    ? readReview(run.kind, result.reply)
    : { kind: run.kind, agrees: false, count: null, text: `It couldn’t review this. ${outcome.why}` }), ...(focus ? { focus } : {}) });
  // One is enough, and one agrees: nobody waits for the others.
  if (loop.plan.oneIsEnough && loop.reviews.at(-1)?.agrees) stopReviews(loop);
  const found = live(loop);
  if (!found) return;
  if (loop.waiting.size) {
    // The task shows one of the runs still going, so Stop and a restart find it.
    if (found.task.run === id) updateTask(found.ref, loop.taskId, { run: [...loop.waiting][0] });
    return;
  }
  roundOver(loop);
}

onRunEnded((id, run, outcome) => (run.role === ROLE.review ? reviewEnded(id, run, outcome) : workEnded(id, run, outcome)));

/**
 * One more round for a task in Review whose reviewers didn't agree: what's still open goes back to the agent that did the
 * work, and they look again.
 * @param {ListRef} ref
 * @param {TodoTask} task
 * @param {RunPlace} place
 * @returns {boolean} whether it started
 */
export function oneMoreRound(ref, task, place) {
  const { plan, review } = task;
  const open = (review?.reviews ?? []).filter(r => !r.agrees);
  if (!plan || !review || !open.length) return false;
  const terminal = review.terminal && plan.run === RUN.terminal && state.tabs.has(review.terminal) ? review.terminal : null;
  const round = review.rounds ?? 1;
  /** @type {Loop} */
  const loop = {
    taskId: task.id, plan: { ...plan, rounds: round + 1 }, place, terminal, round, reply: review.summary, by: review.by,
    reviews: review.reviews ?? [], before: [], waiting: new Set(), earlier: [...(review.earlier ?? [])], session: review.session ?? null, open: [],
  };
  loops.set(task.id, loop);
  setStatus(ref, task.id, TASK_STATUS.progress, { terminal: terminal ?? undefined, plan: loop.plan, stage: { what: STAGE.fixing, round: round + 1 } });
  if (startFix(loop, open)) return true;
  // Its terminal's agent is gone: the fix runs silently instead.
  loop.terminal = null;
  return startFix(loop, open);
}

/**
 * A task in Review goes back to the agent that did the work, with what the user says is still wrong and the files that show
 * it: typed into its terminal while the agent is still there, else silently, in the session it worked in where that's known.
 * Its reviewers, when the plan has some, look again after it.
 * @param {ListRef} ref
 * @param {TodoTask} task
 * @param {{ plan: ImplementPlan, place: RunPlace, terminal: string | null }} where
 * @param {{ words: string, files: readonly string[] }} said files: the names of those attached to say it
 */
export function sendBack(ref, task, { plan, place, terminal }, { words, files }) {
  const asked = { words, files: filesWords(pathsFor(task, place, files)) };
  /** @type {Loop} */
  const loop = {
    taskId: task.id, plan, place, terminal, round: 0, reply: task.review?.summary ?? '', by: task.review?.by ?? '', reviews: [], before: [], waiting: new Set(),
    earlier: [], session: task.review?.session ?? null, open: [], asked,
  };
  loops.set(task.id, loop);
  const stage = { what: STAGE.working, round: 0 };
  const tab = terminal ? state.tabs.get(terminal) : null;
  if (!tab) {
    fixSilently(loop, { ref, task }, stage);
    return;
  }
  const finish = place.server ? SAY_WHAT : ` When you finish, call the termilly MCP tool finish_task with task ${task.id} and a one-line summary again.${FINISH_LAST}`;
  void typeTo(tab, sendBackPrompt(taskWords(task, plan), asked, null, finish));
  setStatus(ref, task.id, TASK_STATUS.progress, { terminal: tab.id, plan, stage, sentBack: true });
}
