// @ts-check
// How each account's 5-hour limit went since Termilly started, for the Usage window's Pace: a point whenever its
// percent moved. In memory only; a window that has reset is forgotten with its next one.

import { on, EVENTS } from './store.js';
import { knownAccounts } from './plan.js';

/** @typedef {{ at: number, used: number }} LimitPoint */

/** @type {Map<string, { resetsAt: number, points: LimitPoint[] }>} */
const seen = new Map();
/** A percent moves a hundred times in a window at most, so this keeps them all. */
const MOST = 200;
/** The same window may say its reset a few minutes apart, in seconds. */
const SAME_WINDOW_S = 300;

/** @param {string} agent @param {string} key */
const idOf = (agent, key) => `${agent} ${key}`;
/** @param {number} a @param {number} b */
const sameWindow = (a, b) => Math.abs(a - b) <= SAME_WINDOW_S;

function follow() {
  for (const { agent, key, limits } of knownAccounts()) {
    const w = limits?.fiveHour;
    if (!w?.resetsAt) continue;
    const was = seen.get(idOf(agent, key));
    const points = was && sameWindow(was.resetsAt, w.resetsAt) ? was.points : [];
    if (points.at(-1)?.used !== w.used) points.push({ at: limits?.at ?? Date.now(), used: w.used });
    seen.set(idOf(agent, key), { resetsAt: w.resetsAt, points: points.slice(-MOST) });
  }
}
on(EVENTS.planChanged, follow);

/**
 * What was seen of an account's window that resets then, oldest first.
 * @param {string} agent
 * @param {string} key
 * @param {number} resetsAt
 * @returns {LimitPoint[]}
 */
export function limitPoints(agent, key, resetsAt) {
  const it = seen.get(idOf(agent, key));
  return it && sameWindow(it.resetsAt, resetsAt) ? it.points : [];
}
