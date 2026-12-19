// @ts-check
// What happened to a To do task and who did it, at the end of its page. js/todo.js notes a status's changes, whoever makes
// them, and js/todofiles.js the files. No page or host here, so it's tested on its own.

import { TASK_STATUS, statusOf } from './todolist.js';
import { DAY_NAME, daysBetween } from './util.js';

/** What can happen to a task. */
export const EVENT = Object.freeze({
  started: 'started', finished: 'finished', accepted: 'accepted', sentBack: 'sentBack', attached: 'attached', made: 'made', issue: 'issue',
  open: 'open', progress: 'progress', review: 'review', done: 'done',
});
/** A task keeps this many, the oldest going first: one an agent works on for days would fill the saved lists. */
export const MAX_EVENTS = 60;
const YOU = 'You';
/** Who changed a task's status when the host did (js/todo.js). */
export const TEAM_RUN = 'A team run';

/**
 * A task with an event more.
 * @param {TaskEvent[] | undefined} history
 * @param {TaskEvent} event
 * @returns {TaskEvent[]}
 */
export const withEvent = (history, event) => [...(history ?? []), event].slice(-MAX_EVENTS);

/** What a status picked by hand says, by status. */
const BY_HAND = Object.freeze({
  [TASK_STATUS.open]: EVENT.open, [TASK_STATUS.progress]: EVENT.progress, [TASK_STATUS.review]: EVENT.review, [TASK_STATUS.done]: EVENT.done,
});

/**
 * What a change of status was: an agent started or finished, its work accepted, or the status only picked. Null when it
 * stays the same (an agent's reviewers looking, a fix).
 * @param {TodoTask} task as it was
 * @param {string} status its new one
 * @param {{ agent?: string, finishedBy?: string, at: number }} by the agent that starts on it, or that says it's finished
 * @returns {TaskEvent | null}
 */
export function statusEvent(task, status, { agent, finishedBy, at }) {
  const was = statusOf(task);
  if (was === status) return null;
  if (status === TASK_STATUS.progress && agent) return { at, what: EVENT.started, by: agent };
  // Undo brings an accepted task back to Review with what its agent said: nobody finished it again.
  if (status === TASK_STATUS.review && finishedBy && was !== TASK_STATUS.done) return { at, what: EVENT.finished, by: finishedBy };
  if (status === TASK_STATUS.done && was === TASK_STATUS.review) return { at, what: EVENT.accepted };
  return { at, what: BY_HAND[/** @type {keyof typeof BY_HAND} */ (status)] };
}

/**
 * An event in words. One with nobody named was the user, or Termilly when an agent was stopped.
 * @type {Readonly<Record<string, (event: TaskEvent) => string>>}
 */
const WORDS = Object.freeze({
  [EVENT.started]: e => `${YOU} started ${e.by} on it`,
  [EVENT.finished]: e => `${e.by} finished`,
  [EVENT.accepted]: () => `${YOU} accepted it`,
  [EVENT.sentBack]: () => `${YOU} sent it back`,
  [EVENT.attached]: e => `${e.by ?? YOU} attached ${e.name}`,
  [EVENT.made]: e => `Made from output in ${e.name}`,
  [EVENT.issue]: e => `${YOU} made issue ${e.name} from it`,
  [EVENT.open]: () => 'Back to Open',
  [EVENT.progress]: e => (e.by ? `${e.by} took it` : 'Set to In progress'),
  [EVENT.review]: () => 'Set to Review',
  [EVENT.done]: e => (e.by ? `${e.by} finished it` : 'Set to Done'),
});

/**
 * A task's events for its page, newest first; when it was added comes last, unless an event says how.
 * @param {TodoTask} task
 * @returns {{ at: number, text: string }[]}
 */
export function historyLines(task) {
  const events = (task.history ?? []).filter(e => WORDS[e.what]).map(e => ({ at: e.at, text: WORDS[e.what](e) }));
  const added = task.history?.some(e => e.what === EVENT.made) ? [] : [{ at: task.created, text: 'Added' }];
  return [...added, ...events].reverse();
}

/**
 * When something happened, as its line says it: the time today, else the day.
 * @param {number} at
 * @param {number} now
 */
export function whenWords(at, now) {
  const days = daysBetween(at, now);
  if (days === 0) return `${DAY_NAME.today} ${new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}`;
  if (days === 1) return DAY_NAME.yesterday;
  const year = new Date(at).getFullYear() === new Date(now).getFullYear() ? {} : /** @type {const} */ ({ year: 'numeric' });
  return new Date(at).toLocaleDateString([], { day: 'numeric', month: 'short', ...year });
}
