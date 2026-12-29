// @ts-check
// The notification center's history (js/inbox.js keeps it): a row per thing an agent or a team said, sorted by what it
// needs. Needs you rows go once answered; Done and Errors rows are kept, read or not, until the user clears them, and
// are saved so a restart keeps them. Only rules here, no page, so they can be tested on their own.

import { AGENT_STATE, AGENT_REPLY } from './constants.js';

/** What a row needs: the user, or nothing (an error, a finish), or it's a schedule's run or a plan limit's news. */
export const STATUS = Object.freeze({ needs: 'needs', error: 'error', done: 'done', schedule: 'schedule', usage: 'usage' });
/** The dots: waiting for the user, an error, finished or answered, a schedule's run, an update. */
export const DOT = Object.freeze({ ask: 'ask', error: 'err', done: 'done', schedule: 'sched', info: 'info' });
/** How many Done and Errors rows are kept, newest first. */
export const HISTORY_MAX = 200;
/** The most of an agent's last reply a row keeps: what the hook passes, with its ellipsis when it was cut. */
export const REPLY_MAX = AGENT_REPLY.maxChars + 1;
/** How many cleared rows are remembered, so what still says the same isn't taken in again. */
export const CLEARED_MAX = 1000;
/** The rows that are saved and kept until cleared. @type {Set<string>} */
const KEPT = new Set([STATUS.error, STATUS.done]);
export const DAY_NAME = Object.freeze({ today: 'Today', yesterday: 'Yesterday' });
/** How an older day reads, e.g. "Tue 2 Dec". */
const DATE_FORMAT = Object.freeze({ weekday: 'short', day: 'numeric', month: 'short' });

/**
 * A row as it's kept: its key, where it's from (a terminal, or a team run with who in it said it), what it said and
 * when, and whether the user has seen it (watched: it happened in front of them). Seen counts for the tabs, the phone
 * and the alerts; only opened (its row clicked) dims it, so a finish stays bright until the user goes to it from here.
 * Reply is the agent's whole last reply when the hook passed it (detail is cut); chat the conversation its terminal
 * held, profile the shell it ran in and remote whether its agent ran on a server, so Open chat can bring it back once the terminal is closed
 * (js/inboxchat.js).
 * @typedef {{ key: string, tabId: string | null, status: string, detail: string, at: number, seen: boolean,
 *   opened?: boolean, watched?: boolean, state?: string, name?: string, wsId?: string | null, permission?: boolean,
 *   team?: { run: string, runName: string, who: string, item?: string } | null, reply?: string | null,
 *   chat?: import('./agentsession.js').KeptAgentSession | null, profile?: string, remote?: boolean }} HistoryRow
 */

/**
 * The group an agent's state goes in; null when it's no news. A team member's finished turn is its team's business
 * (the run adds a row when a task is accepted, and says when its goal looks done), but what it asks, its alerts and its
 * errors are the user's. Desktop notifications, the phones and sounds go by the same (js/notify.js, js/sounds.js).
 * @param {string | undefined} state
 * @param {boolean} teamMember
 */
export function statusOf(state, teamMember) {
  if (state === AGENT_STATE.needsInput || state === AGENT_STATE.attention) return STATUS.needs;
  if (state === AGENT_STATE.error) return STATUS.error;
  if (state === AGENT_STATE.done && !teamMember) return STATUS.done;
  return null;
}

/**
 * The rows with this one first, once; the oldest go past the cap.
 * @template {{ key: string }} R
 * @param {R[]} rows newest first
 * @param {R} row
 * @param {number} [max]
 * @returns {R[]}
 */
export const addRow = (rows, row, max = HISTORY_MAX) => (rows.some(r => r.key === row.key) ? rows : [row, ...rows].slice(0, max));

/**
 * Marks the rows that match as seen.
 * @template {{ seen: boolean }} R
 * @param {R[]} rows
 * @param {(row: R) => boolean} match
 * @returns {{ rows: R[], changed: boolean }}
 */
export const seenWhere = (rows, match) => updateWhere(rows, r => !r.seen && match(r), r => ({ ...r, seen: true }));

/**
 * Marks the rows that match as opened (their row clicked): dimmed once they're seen too (isDimmed).
 * @template {{ opened?: boolean }} R
 * @param {R[]} rows
 * @param {(row: R) => boolean} match
 * @returns {{ rows: R[], changed: boolean }}
 */
export const openedWhere = (rows, match) => updateWhere(rows, r => !r.opened && match(r), r => ({ ...r, opened: true }));

/**
 * Whether a row is dimmed: clicked, and seen. A run's goal clicked while it waits for Finish the run stays bright, and
 * dims once it's finished.
 * @param {{ status: string, seen: boolean, opened?: boolean }} row
 */
export const isDimmed = row => KEPT.has(row.status) && row.seen && row.opened === true;

/**
 * The rows with `change` applied to those `due` picks, and whether there were any.
 * @template R
 * @param {R[]} rows
 * @param {(row: R) => boolean} due
 * @param {(row: R) => R} change
 */
function updateWhere(rows, due, change) {
  let changed = false;
  const after = rows.map(r => {
    if (!due(r)) return r;
    changed = true;
    return change(r);
  });
  return { rows: after, changed };
}

/** @param {number} at */
const startOfDay = at => {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/**
 * The day a row is shown under: Today, Yesterday, or its date.
 * @param {number} at
 * @param {number} now
 */
export function dayLabel(at, now) {
  const today = startOfDay(now);
  if (at >= today) return DAY_NAME.today;
  if (at >= startOfDay(today - 1)) return DAY_NAME.yesterday;
  return new Date(at).toLocaleDateString(undefined, DATE_FORMAT);
}

/**
 * The rows under their days, in the order given.
 * @template {{ at: number }} R
 * @param {R[]} rows newest first
 * @param {number} now
 * @returns {{ label: string, rows: R[] }[]}
 */
export function byDay(rows, now) {
  /** @type {{ label: string, rows: R[] }[]} */
  const days = [];
  for (const r of rows) {
    const label = dayLabel(r.at, now);
    const last = days.at(-1);
    if (last?.label === label) last.rows.push(r);
    else days.push({ label, rows: [r] });
  }
  return days;
}

/**
 * The cleared keys with these added, the newest kept.
 * @param {string[]} kept
 * @param {string[]} keys
 * @param {number} [max]
 */
export const keepCleared = (kept, keys, max = CLEARED_MAX) => [...kept.filter(k => !keys.includes(k)), ...keys].slice(-max);

/**
 * The rows with only the newest keeping their whole reply, so the saved history stays small; the others keep their line.
 * @template {{ reply?: string | null }} R
 * @param {R[]} rows newest first
 * @param {number} [max]
 * @returns {R[]}
 */
export function withRepliesKept(rows, max = AGENT_REPLY.keptInHistory) {
  let kept = 0;
  return rows.map(r => {
    if (!r.reply) return r;
    kept++;
    return kept > max ? { ...r, reply: null } : r;
  });
}

/**
 * A row's conversation as saved, or null when it isn't one (savedAgentSession checks it before it's resumed).
 * @param {unknown} chat
 * @returns {import('./agentsession.js').KeptAgentSession | null}
 */
function keptChat(chat) {
  if (!chat || typeof chat !== 'object') return null;
  const { agentSession, agentKind, agentFolder } = /** @type {Record<string, unknown>} */ (chat);
  if (typeof agentSession !== 'string' || typeof agentKind !== 'string') return null;
  return { agentSession, agentKind, agentFolder: typeof agentFolder === 'string' ? agentFolder : null };
}

/**
 * The Done and Errors rows as saved, without anything that isn't one (the saved state is a file the user may edit).
 * @param {unknown} saved
 * @returns {HistoryRow[]}
 */
export function savedRows(saved) {
  if (!Array.isArray(saved)) return [];
  return saved.filter(r => !!r && typeof r === 'object' && typeof r.key === 'string' && typeof r.at === 'number' && KEPT.has(r.status))
    .slice(0, HISTORY_MAX)
    .map(r => ({ ...r, detail: String(r.detail ?? ''), seen: r.seen === true, opened: r.opened === true, tabId: typeof r.tabId === 'string' ? r.tabId : null,
      reply: typeof r.reply === 'string' ? r.reply.slice(0, REPLY_MAX) : null, chat: keptChat(r.chat), profile: typeof r.profile === 'string' ? r.profile : undefined, remote: r.remote === true }));
}
