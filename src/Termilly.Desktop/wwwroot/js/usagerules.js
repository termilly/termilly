// @ts-check
// The Usage window's rules, no page: how loud a percent is, whether a plan's limit lasts until it resets, the same
// account seen on several computers as one, and when a limit is worth a notification (js/limitalerts.js).

import { agentKind } from './agentkinds.js';
import { isOrgKey } from './planchoice.js';
import { DAY_MS, HOUR_MS, MINUTE_MS, SECOND_MS, WEEK_DAYS } from './util.js';

/** @typedef {import('./planchoice.js').PlanWindow} PlanWindow */
/** @typedef {import('./planchoice.js').PlanLimits} PlanLimits */
/** One of a plan's windows. @typedef {'fiveHour' | 'sevenDay'} WindowName */

/** A whole, in percent. */
export const FULL = 100;
/** From these percents a figure is amber, then red; a limit reaching them is told about too. */
export const HIGH = 80;
export const NEARLY_FULL = 95;

/** How long each of a plan's windows is, and what it's called. @type {Readonly<Record<WindowName, { ms: number, name: string }>>} */
export const WINDOWS = Object.freeze({
  fiveHour: { ms: 5 * HOUR_MS, name: '5-hour' },
  sevenDay: { ms: WEEK_DAYS * DAY_MS, name: 'weekly' },
});
/** Their names. */
export const WINDOW_NAMES = /** @type {WindowName[]} */ (Object.keys(WINDOWS));

/** Limits older than this are dimmed: use elsewhere isn't in them yet. */
export const LIMITS_STALE_MS = 15 * MINUTE_MS;
/** Too early in a window to tell a pace from: under this share of it. */
const PACE_FROM = 0.05;
/** Two readings of one window may say its reset this far apart. */
const SAME_RESET_MS = 5 * MINUTE_MS;

/** How loud a figure is, as a class (css/usage.css, .cu-meter). */
export const LEVEL = Object.freeze({ high: 'high', full: 'full' });
/** @param {number} percent */
export const level = percent => (percent >= NEARLY_FULL ? LEVEL.full : percent >= HIGH ? LEVEL.high : '');

/**
 * A window that hasn't reset yet, or null.
 * @param {PlanWindow | null | undefined} w
 * @param {number} now
 */
export const liveWindow = (w, now) => (w && (!w.resetsAt || w.resetsAt * SECOND_MS > now) ? w : null);

/**
 * How a window is used up: the share of its time that's gone, and when it runs out if it goes on so (null: not before
 * it resets). Null when it doesn't say when it resets.
 * @param {PlanWindow} w
 * @param {WindowName} name
 * @param {number} now
 * @returns {{ gone: number, early: boolean, runsOutAt: number | null } | null}
 */
export function paceOf(w, name, now) {
  if (!w.resetsAt) return null;
  const end = w.resetsAt * SECOND_MS;
  const elapsed = Math.min(WINDOWS[name].ms, Math.max(0, now - (end - WINDOWS[name].ms)));
  const gone = elapsed / WINDOWS[name].ms;
  const early = gone < PACE_FROM;
  const runsOutAt = w.used > 0 && !early ? end - WINDOWS[name].ms + elapsed * (FULL / w.used) : null;
  return { gone, early, runsOutAt: runsOutAt !== null && runsOutAt < end ? Math.max(now, runsOutAt) : null };
}

/**
 * An account as a computer reports it: its agent, plan and limits, and where it's used there ('' for that computer,
 * else a server's name).
 * @typedef {{ agent: string, key: string, plan: string | null, places: string[], limits: PlanLimits | null }} AccountUse
 */

/** Whether two reports of an agent that doesn't name its account (Codex) are of one: their weeks reset together. @param {AccountUse} a @param {AccountUse} b */
function sameWeek(a, b) {
  const [x, y] = [a.limits?.sevenDay?.resetsAt, b.limits?.sevenDay?.resetsAt];
  return !!x && !!y && Math.abs(x - y) * SECOND_MS <= SAME_RESET_MS;
}

/** Whether two computers' reports are of one account: by its organization's id where the agent says it. @param {AccountUse} a @param {AccountUse} b */
const sameAccount = (a, b) => a.agent === b.agent
  && (agentKind(a.agent).limits?.byAccount ? isOrgKey(a.key) && a.key === b.key : sameWeek(a, b));

/**
 * Every computer's accounts, one signed in on several of them once: where it's used, and the newest limits.
 * @param {{ name: string, accounts: AccountUse[] }[]} computers
 * @returns {AccountUse[]}
 */
export function mergeAccounts(computers) {
  /** @type {AccountUse[]} */
  const merged = [];
  for (const { name, accounts } of computers) {
    for (const account of accounts) {
      const here = { ...account, places: account.places.map(p => p || name) };
      const known = merged.find(m => sameAccount(m, here));
      if (!known) {
        merged.push(here);
        continue;
      }
      known.places = [...new Set([...known.places, ...here.places])];
      known.plan ??= here.plan;
      if ((here.limits?.at ?? 0) > (known.limits?.at ?? 0)) known.limits = here.limits;
    }
  }
  return merged;
}

/** What was told of a limit's window: when it resets, how full it was then, and the highest step told. @typedef {{ resetsAt: number, used: number, told: number }} LimitTold */
/** What a limit may be told about. */
export const LIMIT_NEWS = Object.freeze({ high: 1, nearlyFull: 2 });

/**
 * What a limit's new reading is worth telling: the highest step it reached that wasn't told in this window and that the
 * user wants, once.
 * @param {LimitTold | undefined} before
 * @param {PlanWindow} w
 * @param {{ high: boolean, nearlyFull: boolean }} wants
 * @returns {{ told: LimitTold, news: number | null }}
 */
export function limitStep(before, w, wants) {
  const resetsAt = w.resetsAt ?? 0;
  const apart = (resetsAt - (before?.resetsAt ?? 0)) * SECOND_MS;
  // A terminal idle since the last window still says that one: old news.
  if (before && apart < -SAME_RESET_MS) return { told: before, news: null };
  const same = before && apart <= SAME_RESET_MS ? before : null;
  const reached = w.used >= NEARLY_FULL ? NEARLY_FULL : w.used >= HIGH ? HIGH : 0;
  const was = same?.told ?? 0;
  const news = reached <= was ? null
    : reached === NEARLY_FULL && wants.nearlyFull ? LIMIT_NEWS.nearlyFull
      : was < HIGH && wants.high ? LIMIT_NEWS.high : null;
  return { told: { resetsAt: Math.max(same?.resetsAt ?? 0, resetsAt), used: w.used, told: Math.max(was, reached) }, news };
}

/** How long after a reset it's still news: Termilly may have been closed then. */
const RESET_NEWS_MS = 10 * MINUTE_MS;

/**
 * Whether a window told of has reset, and whether that's still news.
 * @param {LimitTold} told
 * @param {number} now
 */
export function resetOf(told, now) {
  const since = now - told.resetsAt * SECOND_MS;
  return { over: told.resetsAt > 0 && since >= 0, news: told.used > 0 && since < RESET_NEWS_MS };
}
