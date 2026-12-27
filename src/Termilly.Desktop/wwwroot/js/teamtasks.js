// @ts-check
// A run's tasks as rows under its Map: a heading that counts the accepted ones, then each task with who has it and
// what it's at. Only markup from the run; the page puts it in place and folds it.

import { escapeHtml, ICONS } from './ui.js';
import { TEAM_TASK_STATE, TEAM_ROLE, RUN_STATE } from './constants.js';
import { asksOf } from './teamstate.js';
import { stateWord, iconHtml, agentBadge, linesHtml } from './teamviews.js';
import { afterText, andList, isReview } from './teamwho.js';
import { waitsText } from './teamlimits.js';

/** @typedef {import('./teamstate.js').TeamRun} TeamRun */
/** @typedef {import('./teamstate.js').RunTask} RunTask */

/** The heading's click, as its data-tm. */
export const TASKS_FOLD = 'foldTasks';

const NEXT = 'Next';
/** What a member does in these states, said after its name. @type {Readonly<Record<string, string>>} */
const DOING_WORD = Object.freeze({ [TEAM_TASK_STATE.working]: 'building', [TEAM_TASK_STATE.inReview]: 'in review' });
/** @type {readonly string[]} */
const NOT_STARTED = Object.freeze([TEAM_TASK_STATE.planned, TEAM_TASK_STATE.ready]);
/** The states in which someone is on a task. @type {readonly string[]} */
const UNDER_WAY = Object.freeze([TEAM_TASK_STATE.working, TEAM_TASK_STATE.blocked, TEAM_TASK_STATE.sentBack, TEAM_TASK_STATE.inReview, TEAM_TASK_STATE.landing]);

/** @param {TeamRun} run @param {number} number */
const isAccepted = (run, number) => run.tasks.find(t => t.number === number)?.state === TEAM_TASK_STATE.landed;

/** The states in which a task holds its builder, until it's accepted or fails. C#: TaskFlow.Busy. @type {readonly string[]} */
const HOLDING = Object.freeze([...UNDER_WAY, TEAM_TASK_STATE.approved]);

/**
 * Whether a task has nobody to start it, by the scheduler's rule (C#: TeamScheduler): every builder (for a design task,
 * the one Designer) holds a task, or the specialist it's for is on another.
 * @param {TeamRun} run @param {RunTask} t
 */
function noneFree(run, t) {
  if (t.who && run.members.some(m => m.specialist && m.name === t.who && m.task != null)) return true;
  const slots = t.role === TEAM_ROLE.designer ? 1 : Math.max(1, run.team.buildersAtOnce);
  return run.tasks.filter(other => other.role === t.role && HOLDING.includes(other.state)).length >= slots;
}

/**
 * What a task that hasn't started says: nothing when it only waits for the task right above it, what it waits for
 * otherwise, and "Next" when it could start but every builder is busy.
 * @param {TeamRun} run @param {RunTask} t
 */
export function waitText(run, t) {
  if (isReview(t)) return afterText(t);
  const left = t.after.filter(n => !isAccepted(run, n));
  // Only a running run starts tasks (C#: TeamScheduler).
  if (!left.length) return run.state === RUN_STATE.running && noneFree(run, t) ? NEXT : '';
  return left.length === 1 && left[0] === t.number - 1 ? '' : afterText({ ...t, after: left });
}

/**
 * Who reviews a task now: the team's Reviewer or specialists, whoever is on it. For a specialist's review row, only
 * that specialist.
 * @param {TeamRun} run @param {RunTask} t
 */
function reviewersNow(run, t) {
  const on = isReview(t) ? t.after[0] : t.number;
  return run.members.filter(m => m.role === TEAM_ROLE.reviewer && m.task === on && (!isReview(t) || m.name === t.who)).map(m => m.name);
}

/** Whether someone is on a task: a specialist's review row only while its specialist is. @param {TeamRun} run @param {RunTask} t */
const underWay = (run, t) => UNDER_WAY.includes(t.state) && (!isReview(t) || reviewersNow(run, t).length > 0);

/** Who is on a task now: its reviewers, else its builder. @param {TeamRun} run @param {RunTask} t */
function membersOn(run, t) {
  const names = t.state === TEAM_TASK_STATE.inReview ? reviewersNow(run, t) : null;
  return run.members.filter(m => (names ? names.includes(m.name) : m.id === t.member));
}

/** Until when a task waits for a usage limit: all who are on it do. @param {TeamRun} run @param {RunTask} t */
function waitsOn(run, t) {
  const on = membersOn(run, t);
  return on.length && on.every(m => waitsText(run, m)) ? waitsText(run, on[0]) : '';
}

/** The words on a row's right. @param {TeamRun} run @param {RunTask} t */
function rowWords(run, t) {
  if (NOT_STARTED.includes(t.state)) return waitText(run, t);
  const doing = DOING_WORD[t.state];
  if (!doing) return stateWord(t.state);
  const holder = run.members.find(m => m.id === t.member)?.name;
  const who = t.state === TEAM_TASK_STATE.inReview ? andList(reviewersNow(run, t)) : holder ?? '';
  const waits = waitsOn(run, t);
  if (who) return `${who} · ${waits ? `${waits[0].toLowerCase()}${waits.slice(1)}` : doing}`;
  // A review row whose specialist is done waits with its task: it says what it reviews.
  return isReview(t) ? afterText(t) : stateWord(t.state);
}

/** @param {number} number */
const numberHtml = number => `<span class="tm-tnum">#${number}</span>`;

/** @param {TeamRun} run @param {RunTask} t @param {boolean} asks it waits on you */
function rowHtml(run, t, asks) {
  const done = t.state === TEAM_TASK_STATE.landed;
  const now = underWay(run, t);
  const look = `${done ? ' done' : ''}${now ? ' now' : ''}${asks ? ' asks' : ''}`;
  const title = escapeHtml(t.title);
  return `<div class="tm-trow${look}"><span class="tm-tmark">${done ? ICONS.tick : '<i></i>'}</span>${numberHtml(t.number)}<span class="tm-ttitle" title="${title}">${title}</span>${done && t.changes ? `<span class="tm-tlines">${linesHtml(t.changes)}</span>` : ''}<span class="tm-twords">${now ? membersOn(run, t).map(m => agentBadge(m.agent)).join('') : ''}${escapeHtml(rowWords(run, t))}</span></div>`;
}

/** The heading: how many are accepted and, folded, the tasks being worked on. @param {TeamRun} run @param {boolean} folded */
function headHtml(run, folded) {
  const accepted = run.tasks.filter(t => t.state === TEAM_TASK_STATE.landed).length;
  // A specialist's review row would name a task already in the line.
  const busy = folded ? run.tasks.filter(t => !isReview(t) && underWay(run, t)) : [];
  const line = busy.map(t => `${numberHtml(t.number)} ${escapeHtml(t.title)}`).join(', ');
  const tip = escapeHtml(busy.map(t => `#${t.number} ${t.title}`).join(', '));
  return `<button class="tm-tasks-head" data-tm="${TASKS_FOLD}" aria-expanded="${!folded}">${iconHtml(folded ? ICONS.chevronRight : ICONS.chevronDown)}<b class="page-cap">Tasks</b><span class="tm-tasks-count">${accepted} of ${run.tasks.length} accepted</span>${line ? `<span class="tm-tasks-now" title="${tip}">${line}</span>` : ''}</button>`;
}

/** The heading and, unless folded, a row per task. @param {TeamRun} run @param {{ folded: boolean }} view */
export function tasksHtml(run, { folded }) {
  const asked = new Set(asksOf(run).map(i => i.task));
  const rows = folded ? '' : `<div class="tm-tlist">${run.tasks.map(t => rowHtml(run, t, asked.has(t.number))).join('')}</div>`;
  return `${headHtml(run, folded)}${rows}`;
}
