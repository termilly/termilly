// @ts-check
// A chat's news (js/agenticrules.js) joined from start to stop (research/mockups/time-line-spans), rules only: a prompt
// until its answer, an agent from its start until it closed, how long each worked and waited for the user in between, and
// where each stands when drawn to scale. js/focustimeline.js draws them.

import { NEWS } from './agenticrules.js';
import { MINUTE_MS } from './util.js';

/** @typedef {import('./agenticrules.js').News} News */

export const DOING = Object.freeze({ work: 'work', wait: 'wait' });
/** What a terminal does from one time to another; to: null while it still does. @typedef {{ doing: string, from: number, to: number | null }} Part */
/** News, what its terminal did after it, and whether that was a new round, after a rest. @typedef {{ one: News, after: string | null, again: boolean }} Mark */
/**
 * One piece of work. own: the chat's, for one of the user's prompts; known, ended: whether its start and its end are; to: null while it goes on;
 * stands: how it stands (WORKING, or the kind of the news that says it).
 * @typedef {{ id: string, tab: string, own: boolean, known: boolean, ended: boolean, from: number, to: number | null, marks: Mark[], parts: Part[], doing: string | null, stands: string }} Job
 */

/** How a job stands while it goes on. */
export const WORKING = 'working';
/** @type {readonly string[]} */
const BEGINS = Object.freeze([NEWS.start, NEWS.prompt, NEWS.again, NEWS.answer]);
/** @type {readonly string[]} */
const HALTS = Object.freeze([NEWS.done, NEWS.error, NEWS.stopped, NEWS.merged, NEWS.closed]);
/** What can still come after a job's end, and is no new one. @type {readonly string[]} */
const LATE = Object.freeze([NEWS.commit, NEWS.merged, NEWS.closed, NEWS.stopped]);
/** What is read from an agent's files, back to its first prompt; the rest is noted as it happens, and only the newest kept. @type {readonly string[]} */
const READ = Object.freeze([NEWS.prompt, NEWS.commit, NEWS.stopped]);

/** @param {string} kind @param {string | null} before */
const doingAfter = (kind, before) => (BEGINS.includes(kind) ? DOING.work : kind === NEWS.ask ? DOING.wait : HALTS.includes(kind) ? null : before);

/** @param {Job} job @param {News} one */
function take(job, one) {
  const doing = doingAfter(one.kind, job.doing);
  job.marks.push({ one, after: doing, again: !job.doing && !!doing && job.marks.length > 0 });
  if (doing === job.doing) return;
  const last = job.parts.at(-1);
  if (last && last.to === null) last.to = one.at;
  if (doing) job.parts.push({ doing, from: one.at, to: null });
  job.doing = doing;
}

/** The kind of news that says how a job stands; that it was closed says nothing. @param {Job} job */
function standOf(job) {
  if (job.doing) return job.doing === DOING.wait ? NEWS.ask : WORKING;
  const kinds = job.marks.map(({ one }) => one.kind);
  return kinds.findLast(kind => HALTS.includes(kind) && kind !== NEWS.closed) ?? kinds.findLast(kind => kind !== NEWS.again) ?? NEWS.again;
}

/** Ends what a job did with the last news of it: how it really ended nobody noted. @param {Job} job */
function leave(job) {
  const part = job.parts.at(-1), last = job.marks[job.marks.length - 1];
  if (part && part.to === null) part.to = last.one.at;
  last.after = null;
  job.doing = null;
}

/** Ends a job that no news ended, unless its terminal still does what it says. @param {Job} job @param {string | null} doing */
function settle(job, doing) {
  if (job.doing && !doing) {
    leave(job);
    job.ended = false;
  }
  const part = job.parts.at(-1);
  if (!job.doing) job.to = part?.to ?? job.marks[job.marks.length - 1].one.at;
  else if (part) part.doing = job.doing = doing ?? job.doing;
}

/**
 * Whether news begins another round while the one before never got its end: Termilly closed, or that is no longer kept. A
 * prompt sent while the agent works is part of what it does.
 * @param {Job} job @param {News} one @param {{ noted: number, next: string | undefined }} known since when its terminal's news are, and what came next
 */
function beginsAnew(job, one, { noted, next }) {
  if (!job.doing) return false;
  const had = (/** @type {string} */ kind) => job.marks.some(mark => mark.one.kind === kind);
  if (one.kind === NEWS.again) return had(NEWS.again) || (!had(NEWS.prompt) && had(NEWS.start));
  return one.kind === NEWS.prompt && had(NEWS.prompt) && (one.at < noted || next === NEWS.again);
}

/** Since when each terminal's news were noted, and what came next after any of them: a prompt, or what was noted. @param {News[]} news oldest first */
function notedOf(news) {
  /** @type {Map<string, number>} */ const since = new Map();
  /** @type {Map<News, string | undefined>} */ const next = new Map();
  /** @type {Map<string, string>} */ const after = new Map();
  for (const one of news.toReversed()) {
    next.set(one, after.get(one.tab));
    if (one.kind === NEWS.prompt || !READ.includes(one.kind)) after.set(one.tab, one.kind);
    if (!READ.includes(one.kind)) since.set(one.tab, one.at);
  }
  return (/** @type {News} */ one) => ({ noted: since.get(one.tab) ?? Infinity, next: next.get(one) });
}

/** @param {News} one @param {boolean} own @returns {Job} */
const newJob = (one, own) => ({ id: `${one.tab}:${one.at}`, tab: one.tab, own, known: BEGINS.includes(one.kind), ended: true, from: one.at, to: null, marks: [], parts: [], doing: null, stands: '' });

/** Whether news only says that a turn is over which the user stopped. @param {Job | undefined} job @param {News} one */
const isStopSaid = (job, one) => one.kind === NEWS.done && !!job && !job.doing && job.marks.findLast(mark => HALTS.includes(mark.one.kind))?.one.kind === NEWS.stopped;

/**
 * The jobs of a chat and its agents, in the order they began.
 * @param {News[]} news
 * @param {string} chat
 * @param {(tab: string) => string | null} doingOf what a terminal does now (DOING), null for nothing
 * @returns {Job[]}
 */
export function jobsOf(news, chat, doingOf) {
  /** @type {Job[]} */
  const jobs = [];
  /** @type {Map<string, Job>} */ const open = new Map();
  /** @type {Map<string, Job>} */ const last = new Map();
  const sorted = news.toSorted((a, b) => a.at - b.at), noted = notedOf(sorted);
  for (const one of sorted) {
    const own = one.tab === chat, before = last.get(one.tab);
    let job = open.get(one.tab);
    if (isStopSaid(before, one)) continue;
    if (!job && before && LATE.includes(one.kind)) {
      before.marks.push({ one, after: null, again: false });
      continue;
    }
    if (job && beginsAnew(job, one, noted(one))) {
      leave(job);
      if (own) {
        job.ended = false;
        job.to = job.parts.at(-1)?.to ?? job.from;
        job = undefined;
      }
    }
    if (!job) {
      job = newJob(one, own);
      jobs.push(job);
      open.set(one.tab, job);
      last.set(one.tab, job);
    }
    take(job, one);
    // An agent's rounds are one job until it's closed, the chat's prompts each their own.
    if (own ? !HALTS.includes(one.kind) : one.kind !== NEWS.closed) continue;
    job.to = job.parts.at(-1)?.to ?? one.at;
    open.delete(one.tab);
  }
  for (const [tab, job] of open) settle(job, doingOf(tab));
  for (const job of jobs) job.stands = standOf(job);
  return jobs;
}

/** Those that go on first, then the last to stop. @param {Job[]} jobs */
export const newestJobs = jobs => jobs.toSorted((a, b) => (a.to === b.to ? b.from - a.from : (b.to ?? Infinity) - (a.to ?? Infinity)));

/** How long a job did something, in milliseconds. @param {Job} job @param {string} doing @param {number} now */
export const timeOf = (job, doing, now) => job.parts.reduce((sum, part) => sum + (part.doing === doing ? Math.max(0, (part.to ?? now) - part.from) : 0), 0);

/**
 * A job's marks that show, oldest first; what followed one that doesn't is said by the one before it.
 * @param {Job} job
 * @param {(mark: Mark) => boolean} shows
 */
export function marksShown(job, shows) {
  /** @type {Mark[]} */
  const marks = [];
  for (const mark of job.marks) {
    const before = marks.at(-1);
    if (shows(mark)) marks.push({ ...mark }); else if (before && mark.after) before.after = mark.after;
  }
  return marks;
}

// ---- Drawn to scale ----

/** A stretch of work without a rest. @typedef {{ job: Job, from: number, to: number, parts: Part[] }} Stretch */
/** @typedef {{ perMinute: number, least: number, rest: number, gap: number }} Scale heights in pixels: a minute's, a block's at least, a rest's, and a longer one's that is cut out */
/** @typedef {{ top: number, height: number }} Span */
/** @typedef {Span & { job: Job, column: number, columns: number, from: number, to: number, waits: Span[] }} Block */

/** A longer rest than this is cut out, and says how long it was. */
const CUT_AFTER_MS = 20 * MINUTE_MS;
/** What takes longer is drawn no taller: a night's work would be all there is to see. */
const TALLEST_MS = 60 * MINUTE_MS;

/** @param {Job[]} jobs @param {number} now @returns {Stretch[]} */
function stretchesOf(jobs, now) {
  const all = jobs.flatMap(job => {
    /** @type {Stretch[]} */
    const own = [];
    for (const part of job.parts) {
      const to = part.to ?? now, before = own.at(-1);
      if (before && part.from <= before.to) {
        before.to = Math.max(before.to, to);
        before.parts.push(part);
      } else own.push({ job, from: part.from, to, parts: [part] });
    }
    return own.length ? own : [{ job, from: job.from, to: job.to ?? now, parts: [] }];
  });
  // One that took no time still has a start before its end.
  return all.map(one => ({ ...one, to: Math.max(one.to, one.from + 1) })).sort((a, b) => a.from - b.from);
}

/** Puts stretches at the same time beside each other, the others as wide as there is room. @param {Stretch[]} all */
function columnsOf(all) {
  /** @type {Map<Stretch, { column: number, columns: number }>} */
  const places = new Map();
  /** @type {Stretch[]} */ let together = [];
  /** When each column is free. @type {number[]} */ let free = [];
  const close = () => { for (const one of together) Object.assign(places.get(one) ?? {}, { columns: free.length }); };
  for (const one of all) {
    if (free.length && free.every(at => at <= one.from)) {
      close();
      [together, free] = [[], []];
    }
    const found = free.findIndex(at => at <= one.from), column = found < 0 ? free.length : found;
    free[column] = one.to;
    together.push(one);
    places.set(one, { column, columns: 1 });
  }
  close();
  return places;
}

/**
 * Where each moment is, from the oldest up, and the rests that were cut out.
 * @param {Stretch[]} all by their start @param {number} now @param {Scale} scale
 */
function heightsOf(all, now, scale) {
  const moments = [...new Set(all.flatMap(({ from, to, parts }) => [from, to, ...parts.map(p => p.from), ...parts.map(p => p.to ?? now)]))].sort((a, b) => a - b);
  /** @type {Map<number, number>} */ const y = new Map();
  /** @type {{ from: number, to: number }[]} */ const cuts = [];
  /** @type {Map<number, Stretch[]>} */ const ends = new Map();
  for (const one of all) ends.set(one.to, [...(ends.get(one.to) ?? []), one]);
  let before = moments[0], height = 0, busy = 0, next = 0;
  for (const at of moments) {
    const took = at - before;
    if (busy > before) height += (Math.min(took, TALLEST_MS) / MINUTE_MS) * scale.perMinute;
    else if (took > CUT_AFTER_MS) {
      height += scale.gap;
      cuts.push({ from: before, to: at });
    } else if (took) height += scale.rest;
    for (const one of ends.get(at) ?? []) height = Math.max(height, (y.get(one.from) ?? 0) + scale.least);
    y.set(at, height);
    for (; next < all.length && all[next].from <= at; next++) busy = Math.max(busy, all[next].to);
    before = at;
  }
  return { of: (/** @type {number} */ at) => y.get(at) ?? 0, total: height, cuts };
}

/**
 * Jobs as blocks, the newest at the top: as tall as the work was long.
 * @param {Job[]} jobs @param {number} now @param {Scale} scale
 * @returns {{ height: number, blocks: Block[], cuts: (Span & { took: number })[], times: { top: number, at: number }[] }}
 */
export function toScale(jobs, now, scale) {
  const all = stretchesOf(jobs, now), places = columnsOf(all), y = heightsOf(all, now, scale);
  const span = (/** @type {number} */ from, /** @type {number} */ to) => ({ top: y.total - y.of(to), height: y.of(to) - y.of(from) });
  const blocks = all.map(({ job, from, to, parts }, i) => {
    const place = places.get(all[i]) ?? { column: 0, columns: 1 };
    return { job, from, to, ...place, ...span(from, to), waits: parts.filter(p => p.doing === DOING.wait).map(p => span(p.from, p.to ?? now)) };
  });
  const times = [...new Set(all.flatMap(({ job, from, to }) => [...(job.known ? [from] : []), ...(job.ended ? [to] : [])]))].sort((a, b) => b - a).map(at => ({ at, top: y.total - y.of(at) }));
  return { height: y.total, blocks: blocks.reverse(), cuts: y.cuts.map(({ from, to }) => ({ ...span(from, to), took: to - from })), times };
}
