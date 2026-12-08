// @ts-check
// Which notifications show a balloon beside Minimal's dots (js/inboxalert.js), and which of several: what needs the
// user or failed, and a team's finished work (a run whose goal looks met, a task the team accepted on its own).

import { DOT } from './inboxgroups.js';
import { TEAM_INBOX, TEAM_TASK_STATE, TEAM_ROLE, TEAM_MESSAGE } from './constants.js';
import { isReview } from './teamwho.js';
import { landedKey } from './teamevents.js';

/** @typedef {import('./teamstate.js').TeamRun} TeamRun */
/** @typedef {import('./teamstate.js').RunTask} RunTask */
/** What the choice looks at: its dot, when it was, and when a team's finished work was (null for the rest). @typedef {{ dot: string, at: number, finishedAt: number | null }} Candidate */

/** The kinds that alert: they flash the button, open the center and win over finished work. @type {Set<string>} */
export const ALERTS = new Set([DOT.ask, DOT.error]);

/** The task a "landed" message is about: yours name it in their words only. */
const ACCEPTED_TASK = /^#(\d+)\b/;

/** @param {TeamRun} run @param {RunTask} task whether the team took it in, not you */
function byTheTeam(run, task) {
  if (task.acceptedByItself) return true;
  // A team that doesn't ask still shows a card after a landing that failed: answered, you accepted it.
  return run.team?.asks?.land === false && !run.inbox.some(i => i.kind === TEAM_INBOX.land && i.task === task.number && i.answer != null);
}

/**
 * When the team accepted the task of this row on its own; null when it didn't. The row's own time is when it was
 * taken in, which can be long after (or a restart after) the task went in.
 * @param {TeamRun} run @param {string} key
 */
function acceptedAt(run, key) {
  const task = run.tasks.find(t => landedKey(run.id, t.number) === key);
  if (!task || task.state !== TEAM_TASK_STATE.landed || task.role === TEAM_ROLE.designer || isReview(task) || !byTheTeam(run, task)) return null;
  const message = run.messages.findLast(m => m.kind === TEAM_MESSAGE.landed && (m.task ?? Number(ACCEPTED_TASK.exec(m.text)?.[1])) === task.number);
  return message ? Date.parse(message.at) || null : null;
}

/**
 * When a history row's finished work happened, if it's a team's and gets a balloon; null otherwise.
 * @param {import('./inboxhistory.js').HistoryRow} row @param {TeamRun | null} run its run
 */
export function finishedAt(row, run) {
  if (!run) return null;
  const item = row.team?.item ? run.inbox.find(i => i.id === row.team?.item) : null;
  if (item) return item.kind === TEAM_INBOX.goal && item.answer == null ? row.at : null;
  return acceptedAt(run, row.key);
}

/** Whether a notification gets a balloon at all. @param {Candidate} item */
export const balloons = item => ALERTS.has(item.dot) || item.finishedAt !== null;

/** Whether the balloon showing keeps its place from a team's finished work. @param {Candidate | null} showing */
export const holdsPlace = showing => !!showing && ALERTS.has(showing.dot);

/**
 * The team's finished work to show among what just came in: the newest, unless one that alerts is showing.
 * @template {Candidate} T
 * @param {T[]} fresh @param {Candidate | null} showing @param {number} since older work isn't news
 * @returns {T | null}
 */
export function finishedBalloon(fresh, showing, since) {
  if (holdsPlace(showing)) return null;
  const news = fresh.filter(i => i.finishedAt !== null && i.finishedAt >= since);
  return news.sort((a, b) => Number(b.finishedAt) - Number(a.finishedAt))[0] ?? null;
}
