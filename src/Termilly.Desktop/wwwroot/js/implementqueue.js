// @ts-check
// Implement's queue, as rules: which of a job's tasks starts next, when one that waits for a time starts, and whether a limit
// ran out. A job is what was started from Implement's window once: one task, or several (js/implementjobs.js runs them).
// Pure (tests/js/implementqueue.test.mjs).

import { LIMIT, LIMITS, LIMIT_NAMES, atOnceOf } from './implementsetup.js';

/** @typedef {import('./implementsetup.js').Setup} Setup */
/** @typedef {import('./implementsetup.js').Limits} Limits */

/** Where one of a job's tasks is: it waits, its worktree is being made, an agent is on it, or it's through. */
export const ITEM = Object.freeze({ waiting: 'waiting', starting: 'starting', going: 'going', over: 'over' });

/**
 * @typedef {{ turns: number, cost: number }} Spent
 * @typedef {object} JobItem
 * @property {string} task its To do task
 * @property {number} [line] the step of it, when only that is done
 * @property {string} [step] that step's words, as lines move
 * @property {string} branch the new branch it gets
 * @property {import('./implementsetup.js').AgentPick} [by] its own agent
 * @property {string} state one of ITEM
 * @property {string} [run] the team run that does it
 * @property {string} [made] its worktree's folder, once it's made
 * @typedef {object} Job
 * @property {string} id
 * @property {{ kind: string, id: string }} ref the list its tasks are in
 * @property {JobItem[]} items
 * @property {boolean} together one team run does them all
 * @property {Setup} setup
 * @property {import('./implementsetup.js').Part[]} parts the user's own subtasks
 * @property {string} note
 * @property {string[] | null} gets what of the task the agent gets; null for all of it
 * @property {string} folder where the list is, or the repository an issue is in
 * @property {string} root the repository; '' when the folder isn't in one
 * @property {number | null} startAt when it's to start; null for at once
 * @property {number | null} startedAt when its limits began to count
 * @property {string} [paused] why it doesn't go on
 * @property {Spent} spent what its silent runs took
 * @property {Record<string, Spent>} seen what each terminal session of it took so far
 */

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const ALL_PERCENT = 100;
/** A start missed by more than this (Termilly was closed) waits for the user: the night it was meant for is over. */
export const MISSED_MS = 10 * MINUTE_MS;
/** The hour "Tonight" is. */
const NIGHT_HOUR = 23;
/** How long after a limit resets it starts: the agent's service can be a little late. */
const AFTER_RESET_MS = MINUTE_MS;

/** The next 23:00. @param {number} now */
export function nightAt(now) {
  const at = new Date(now);
  at.setHours(NIGHT_HOUR, 0, 0, 0);
  if (at.getTime() <= now) at.setDate(at.getDate() + 1);
  return at.getTime();
}

/** Whether the next 23:00 is today's. @param {number} now */
export const isTonight = now => new Date(nightAt(now)).getDate() === new Date(now).getDate();

/**
 * When a limit that resets then lets it start; null when that isn't known or is over.
 * @param {number | null | undefined} resetsAt in seconds
 * @param {number} now
 */
export function afterReset(resetsAt, now) {
  const at = resetsAt ? resetsAt * SECOND_MS + AFTER_RESET_MS : 0;
  return at > now ? at : null;
}

/** @param {Job} job @param {string} state */
const inState = (job, state) => job.items.filter(item => item.state === state);

/** Whether all of a job is through. @param {Job} job */
export const isOver = job => job.items.every(item => item.state === ITEM.over);

/** Whether an agent is on any of it. @param {Job} job */
export const isGoing = job => job.items.some(item => item.state === ITEM.going || item.state === ITEM.starting);

/** Whether a job waits for its time. @param {Job} job @param {number} now */
export const isEarly = (job, now) => job.startAt !== null && job.startAt > now;

/** Whether a job's time went by while nobody was there to start it. @param {Job} job @param {number} now */
export const isMissed = (job, now) => job.startAt !== null && job.startedAt === null && now - job.startAt > MISSED_MS;

/**
 * What of a job starts now: none while it's paused or early, all of it when it's done together, else as many as go at once.
 * @param {Job} job
 * @param {number} now
 * @returns {JobItem[]}
 */
export function nextOf(job, now) {
  if (job.paused || isEarly(job, now)) return [];
  const waiting = inState(job, ITEM.waiting);
  if (job.together) return waiting;
  const busy = inState(job, ITEM.going).length + inState(job, ITEM.starting).length;
  return waiting.slice(0, Math.max(0, atOnceOf(job.setup, job.items.length) - busy));
}

/** What a job took: its silent runs, and the sessions in its terminals. @param {Job} job @returns {Spent} */
export const spentOf = job => Object.values(job.seen).reduce((sum, s) => ({ turns: sum.turns + s.turns, cost: sum.cost + s.cost }), job.spent);

/** How many turns a job has left; null without a limit on them. @param {Job} job */
export const turnsLeft = job => (job.setup.limits.turns ? Math.max(1, job.setup.limits.turns - spentOf(job).turns) : null);

/** What a limit is out of, as its pause says it. @type {Readonly<Record<string, (value: number) => string>>} */
const OUT = Object.freeze({
  turns: value => `its ${value} turns are used up`,
  minutes: value => `its ${value} minutes are up`,
  cost: value => `it cost $${value}`,
  usage: value => `only ${value}% of the 5-hour limit is left`,
});

/**
 * Which of a job's limits ran out, in words; '' while none did.
 * @param {Job} job
 * @param {number} now
 * @param {number | null} used how much of the 5-hour limit is used, in percent; null when that isn't known
 */
export function ranOut(job, now, used) {
  const spent = spentOf(job);
  const { limits } = job.setup;
  /** @type {Readonly<Record<string, number>>} */
  const now_ = { turns: spent.turns, minutes: job.startedAt === null ? 0 : (now - job.startedAt) / MINUTE_MS, cost: spent.cost };
  const name = LIMIT_NAMES.find(limit => {
    const value = limits[limit];
    if (!value) return false;
    return limit === LIMIT.usage ? used !== null && ALL_PERCENT - used <= value : now_[limit] >= value;
  });
  return name ? OUT[name](/** @type {number} */ (limits[name])) : '';
}

/**
 * The agents of these that don't say what they cost, so a limit on it couldn't stop them.
 * @param {readonly string[]} agents
 * @param {(agent: string) => boolean} saysCost
 */
export const unpriced = (agents, saysCost) => [...new Set(agents)].filter(agent => !saysCost(agent));

/** Whether a job has a limit to look after. @param {Job} job */
export const hasLimits = job => LIMIT_NAMES.some(name => !!job.setup.limits[name] && name in LIMITS);

/**
 * What a task that waits in a job says in its row; '' when it doesn't wait.
 * @param {Job} job
 * @param {JobItem} item
 * @param {number} now
 * @param {(at: number) => string} time
 */
export function waitWords(job, item, now, time) {
  if (item.state !== ITEM.waiting) return '';
  if (job.paused) return `Paused: ${job.paused}`;
  if (isEarly(job, now)) return `Starts at ${time(/** @type {number} */ (job.startAt))}`;
  const before = job.items.slice(0, job.items.indexOf(item)).filter(other => other.state !== ITEM.over).length;
  return before ? `Starts after ${before === 1 ? 'one other' : `${before} others`}` : 'Starts next';
}
