// @ts-check
// Agentic, a workspace's third view (js/workspaceview.js; research/mockups/agentic-view, E), rules only: what is news in
// its time line, which group an agent stands in, and how the time line stands: a group per agent, or by time.

import { AGENT_STATE } from './constants.js';

/** What happened, in the time line. Prompts and commits come from the agent's own files, the rest is noted as it happens (js/workspacenews.js). */
export const NEWS = Object.freeze({
  start: 'start', ask: 'ask', answer: 'answer', done: 'done', error: 'error', merged: 'merged', closed: 'closed', prompt: 'prompt', commit: 'commit',
  again: 'again', stopped: 'stopped',
});
/** What only the time line beside a chat reads (js/focustimeline.js): that a round of work began, and that the user stopped it. @type {readonly string[]} */
const UNLISTED = Object.freeze([NEWS.again, NEWS.stopped]);
/** Whether news has a row of its own in Agentic. @param {News} one */
export const isListed = one => !UNLISTED.includes(one.kind);
/** A piece of news. tab: whose; chat: the one it all started from; profile: its then, for once it's closed (its name isn't kept: it can hold words of a prompt); text: a prompt's or a commit's. @typedef {{ kind: string, at: number, tab: string, chat: string, profile: string, text?: string }} News */

/** A workspace keeps this many that are listed, the newest, and the others between them. */
export const MOST_NEWS = 100;
/** @type {readonly string[]} */
const GIT_NEWS = Object.freeze([NEWS.commit, NEWS.merged]);
/** Whether it's git's news: it has its icon, the rest have the agent's. @param {string} kind */
export const isGit = kind => GIT_NEWS.includes(kind);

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

/** Whether a terminal began to work between two looks; with the user's answer it only goes on. @param {Standing} before @param {Standing} now */
export const beganBetween = (before, now) => now.state === AGENT_STATE.working && before.state !== AGENT_STATE.working && before.state !== AGENT_STATE.needsInput;

/** The list with one more, the oldest gone past the cap. @param {News[] | undefined} list @param {News} one */
export function withNews(list, one) {
  const all = [...(list ?? []), one], listed = all.filter(isListed);
  const kept = listed.length > MOST_NEWS ? all.slice(all.indexOf(listed[listed.length - MOST_NEWS])) : all;
  // The others have a cap of their own, so they never take a listed one's place.
  let over = kept.filter(other => !isListed(other)).length - MOST_NEWS;
  return over > 0 ? kept.filter(other => isListed(other) || over-- <= 0) : kept;
}

/** The groups an agent stands in, in their order. */
export const STANDS = Object.freeze({ needs: 'needs', working: 'working', idle: 'idle', done: 'done' });

/**
 * The group of a terminal the chat started.
 * @param {{ needs: boolean, failed: boolean, busy: boolean, finished: boolean }} t
 */
export const standsIn = ({ needs, failed, busy, finished }) => (needs || failed ? STANDS.needs : busy ? STANDS.working : finished ? STANDS.done : STANDS.idle);

/** News, newest first. @param {News[]} news */
export const newestFirst = news => news.toSorted((a, b) => b.at - a.at);

/**
 * News as groups, newest first: all of an agent's in one, where its newest is. What the chat itself does stands alone.
 * @param {News[]} news
 * @param {string} chat
 * @returns {News[][]}
 */
export function newsByAgent(news, chat) {
  /** @type {Map<string | News, News[]>} */
  const groups = new Map();
  for (const one of newestFirst(news)) {
    const key = one.tab === chat ? one : one.tab, group = groups.get(key);
    if (group) group.push(one); else groups.set(key, [one]);
  }
  return [...groups.values()];
}

/** An agent's news with the same several times in a row as one, unless each says something of its own. @param {News[]} news @returns {News[][]} */
export function repeats(news) {
  /** @type {News[][]} */
  const rows = [];
  for (const one of news) {
    const row = rows.at(-1);
    if (row && row[0].kind === one.kind && !one.text && !row[0].text) row.push(one); else rows.push([one]);
  }
  return rows;
}

/** An agent's line beside the rows: which one (null: there were too many at once), and the rows it goes from and to. @typedef {{ lane: number | null, from: number, to: number }} Lane */

/**
 * The agents' lines beside news by time: each as far left as is free from its first row to its last.
 * @param {News[]} rows
 * @param {string} chat it has none
 * @param {number} most
 */
export function lanesOf(rows, chat, most) {
  /** @type {Map<string, Lane>} */
  const lanes = new Map();
  rows.forEach(({ tab }, i) => {
    const known = lanes.get(tab);
    if (known) known.to = i; else if (tab !== chat) lanes.set(tab, { lane: null, from: i, to: i });
  });
  /** The last row each line is taken to. @type {number[]} */
  const ends = [];
  for (const one of lanes.values()) {
    const free = ends.findIndex(end => end < one.from), lane = free < 0 ? ends.length : free;
    if (lane >= most) continue;
    one.lane = lane;
    ends[lane] = one.to;
  }
  return lanes;
}
