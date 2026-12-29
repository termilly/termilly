// @ts-check
// Agentic, a workspace's third view (js/workspaceview.js; research/mockups/agentic-view, E), rules only: what is news in
// its time line, which group an agent stands in, and which news go together as one row.

import { AGENT_STATE } from './constants.js';

/** What happened, in the time line. Prompts and commits come from the agent's own files, the rest is noted as it happens (js/workspacenews.js). */
export const NEWS = Object.freeze({
  start: 'start', ask: 'ask', answer: 'answer', done: 'done', error: 'error', merged: 'merged', closed: 'closed', prompt: 'prompt', commit: 'commit',
});
/** A piece of news. tab: whose; chat: the one it all started from; profile: its then, for once it's closed (its name isn't kept: it can hold words of a prompt); text: a prompt's or a commit's. @typedef {{ kind: string, at: number, tab: string, chat: string, profile: string, text?: string }} News */

/** A workspace keeps this many, the newest. */
export const MOST_NEWS = 100;
/** The same from several agents within this long of each other is one row, also with a few others between. */
const TOGETHER_MS = 4 * 60 * 1000;
const LOOK_BACK = 4;

/** How a terminal stood when it was last looked at. @typedef {{ state: string | null, merged: string | null }} Standing */

/**
 * What became of a terminal between two looks, or null when it's no news.
 * @param {Standing} before
 * @param {Standing} now
 */
export function newsBetween(before, now) {
  if (now.merged && now.merged !== before.merged) return NEWS.merged;
  if (now.state === before.state) return null;
  if (now.state === AGENT_STATE.needsInput) return NEWS.ask;
  if (now.state === AGENT_STATE.error) return NEWS.error;
  if (now.state === AGENT_STATE.done) return NEWS.done;
  return before.state === AGENT_STATE.needsInput && now.state === AGENT_STATE.working ? NEWS.answer : null;
}

/** The list with one more, the oldest gone past the cap. @param {News[] | undefined} list @param {News} one */
export const withNews = (list, one) => [...(list ?? []), one].slice(-MOST_NEWS);

/** The groups an agent stands in, in their order. */
export const STANDS = Object.freeze({ needs: 'needs', working: 'working', idle: 'idle', done: 'done' });

/**
 * The group of a terminal the chat started.
 * @param {{ needs: boolean, failed: boolean, busy: boolean, finished: boolean }} t
 */
export const standsIn = ({ needs, failed, busy, finished }) => (needs || failed ? STANDS.needs : busy ? STANDS.working : finished ? STANDS.done : STANDS.idle);

/**
 * News as the time line's rows, newest first: the same from several agents close together is one.
 * @param {News[]} news
 * @param {string} chat the workspace's chat: what it does stands alone
 * @returns {News[][]}
 */
export function newsRows(news, chat) {
  /** @type {News[][]} */
  const rows = [];
  for (const one of news.toSorted((a, b) => b.at - a.at)) {
    const row = one.tab === chat ? undefined : rows.slice(-LOOK_BACK).find(([first]) => first.tab !== chat && first.kind === one.kind && first.at - one.at < TOGETHER_MS);
    if (row) row.push(one); else rows.push([one]);
  }
  return rows;
}

/** A row's key: its oldest, so one that grows stays open. @param {News[]} row */
export const rowKey = row => `${row.at(-1)?.kind}:${row.at(-1)?.at}:${row.at(-1)?.tab}`;

/** How many different terminals a row is of. @param {News[]} row */
export const howMany = row => new Set(row.map(n => n.tab)).size;
