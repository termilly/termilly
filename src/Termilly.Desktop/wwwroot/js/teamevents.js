// @ts-check
// What a team run adds to the notification center's history (js/inbox.js): a task accepted and the run looking done
// go to Done; a failed task, a stuck landing and a failed check to Errors. What waits on the user in a run (a plan, a
// question, a task to accept) is live, not history: js/teaminbox.js shows it under Needs you until it's answered.

import { TEAM_INBOX, TEAM_TASK_STATE, AGENT_STATE } from './constants.js';
import { STATUS } from './inboxhistory.js';

/** The key a run's events start with. */
const PREFIX = 'team:';
const ACCEPTED = 'Accepted';
const CHECK_FAILED = 'The check failed';
/** The run's asks that are history, and the group each goes in. @type {Map<string, string>} */
const ASK_STATUS = new Map([[TEAM_INBOX.goal, STATUS.done], [TEAM_INBOX.failed, STATUS.error], [TEAM_INBOX.stuck, STATUS.error]]);

/** The key of the row that says a task was accepted. @param {string} run @param {number} number */
export const landedKey = (run, number) => `${PREFIX}${run}:landed:${number}`;

/**
 * Who in a run asks or says something: the member, and its task.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {{ from: string, task: number | null }} item
 * @param {(run: import('./teamstate.js').TeamRun, id: string) => string} nameOf
 */
export const whoOf = (run, item, nameOf) => `${nameOf(run, item.from)}${item.task ? ` · #${item.task}` : ''}`;

/**
 * A run's ask's key in the notification center: not a terminal's note, nor a history row.
 * @param {string} run
 * @param {string} item
 */
export const teamAskKey = (run, item) => `team-ask:${run}:${item}`;

/**
 * The key of a run's ask's row in the notification center, history or waiting.
 * @param {string} run @param {{ id: string, kind: string }} item
 */
export const askRowKey = (run, item) => (isHistoryAsk(item.kind) ? historyKey(run, item.id) : teamAskKey(run, item.id));
/** @param {string} run @param {string} item */
const historyKey = (run, item) => `${PREFIX}${run}:${item}`;

/** What a click on a run's row does: open the run's page (js/teaminbox.js). */
export const TEAM_OPEN = 'open';
/** What a click on a run's finished row does: open the run's page on its Summary (js/teaminbox.js). */
export const TEAM_SUMMARY = 'summary';

/** A short fingerprint of a text, for a key that tells one check's failure from the next. @param {string} text */
const fingerprint = text => [...text].reduce((h, c) => (Math.imul(h, HASH_STEP) + c.charCodeAt(0)) | 0, 0).toString(HASH_BASE);
const HASH_STEP = 31;
const HASH_BASE = 36;

/** The setting that allows a finished run's desktop notification: the one for agents that finish. */
const FINISHED_SETTING = 'notifications.done';

/**
 * How a run's ask is told on the desktop and the phones: a goal that looks done as the run finished (by the setting for
 * finished agents), the rest as needing you, always.
 * @param {string} kind
 * @param {string} runName
 * @returns {{ title: string, state: string, setting: string | null }}
 */
export const teamAlertOf = (kind, runName) => (kind === TEAM_INBOX.goal
  ? { title: `${runName}: finished`, state: AGENT_STATE.done, setting: FINISHED_SETTING }
  : { title: `${runName}: needs you`, state: AGENT_STATE.needsInput, setting: null });

/** Whether a run's ask is history (Done or Errors) rather than something waiting under Needs you. @param {string} kind */
export const isHistoryAsk = kind => ASK_STATUS.has(kind);

/**
 * A run's event: its key, its group, when, what it says, and who in the run said it, empty for an accepted task (item: the ask it came from,
 * whose buttons it keeps while it's open).
 * @typedef {{ key: string, status: string, at: number, detail: string, run: string, runName: string, who: string,
 *   item?: string }} TeamEvent
 */

/**
 * What the run has to tell, as events; each has a key of its own, so taking them again adds nothing.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {(run: import('./teamstate.js').TeamRun, id: string) => string} nameOf a member's name
 * @param {number} now when the events are taken: accepted tasks have no time of their own
 * @returns {TeamEvent[]}
 */
export function teamEvents(run, nameOf, now) {
  const from = { run: run.id, runName: run.name };
  const landed = run.tasks.filter(t => t.state === TEAM_TASK_STATE.landed);
  // Once every task is in, the run's "goal looks met" row says so: a row for the last task would say it twice. A team
  // that doesn't ask about the goal finishes without that row, so its tasks keep theirs.
  const goalSaysIt = !!run.team?.asks?.goal && landed.length === run.tasks.length;
  /** @type {TeamEvent[]} */
  const events = (goalSaysIt ? [] : landed).map(t => ({
    ...from, key: landedKey(run.id, t.number), status: STATUS.done, at: now, detail: `${ACCEPTED}: #${t.number} ${t.title}`, who: '',
  }));
  for (const item of run.inbox) {
    const status = ASK_STATUS.get(item.kind);
    if (!status || !item.forYou) continue;
    events.push({ ...from, key: historyKey(run.id, item.id), status, at: Date.parse(item.at) || now, detail: item.text, who: whoOf(run, item, nameOf), item: item.id });
  }
  const failed = run.resolve?.checkFailed;
  if (failed != null) {
    const line = failed.split('\n').find(l => l.trim())?.trim();
    events.push({ ...from, key: `${PREFIX}${run.id}:check:${run.resolve?.before ?? ''}:${fingerprint(failed)}`, status: STATUS.error, at: now,
      detail: line ? `${CHECK_FAILED}: ${line}` : CHECK_FAILED, who: run.check });
  }
  return events;
}
