// @ts-check
// A To do task's steps when a team run took it: its own, as the user wrote them, and the team's tasks, which the host
// writes after them (TeamTodo.cs, "[ ] #1 Title"). They are the same work told twice, so they're counted and shown apart.

import { detailLines, tickSub } from './todolist.js';

/** @typedef {import('./todolist.js').DetailLine} DetailLine */
/** @typedef {{ done: number, all: number, team: boolean }} StepCount how many are done, and whether they're the team's tasks */

/**
 * A description as typed, with the steps ticked or unticked elsewhere meanwhile (an agent, the phone) as they are there.
 * @param {string} typed
 * @param {string} from what the typing started from
 * @param {string} now what it has become elsewhere
 */
export function keepTicks(typed, from, now) {
  if (from === now) return typed;
  /** @param {string} text */
  const steps = text => detailLines(text).filter(line => line.sub);
  const before = steps(from);
  const changed = steps(now).filter(step => before.some(b => b.text === step.text && b.done !== step.done));
  return steps(typed).reduce((text, line) => {
    const step = changed.find(c => c.text === line.text);
    return step ? tickSub(text, line.at, !!step.done) : text;
  }, typed);
}

/**
 * A description without one of its steps; undefined when nothing is left.
 * @param {string} details
 * @param {number} at its line
 */
export const withoutStep = (details, at) => details.split('\n').filter((_, i) => i !== at).join('\n') || undefined;

/**
 * A description with a deleted step back: before the first line still there of those that came after it, so several put
 * back keep their order; with none of them left, where it was (the last one, at the end).
 * @param {string | undefined} details as it is now
 * @param {string} before as it was with the step
 * @param {number} at the step's line in it
 */
export function withStep(details, before, at) {
  if (details === withoutStep(before, at)) return before;
  const lines = details ? details.split('\n') : [];
  const was = before.split('\n');
  // A step ticked or unticked since is the same line.
  const plain = (/** @type {string} */ line) => line.replace(/\[[ xX]?\]/, '[]').trim();
  const now = lines.map(plain);
  const next = was.slice(at + 1).map(plain).find(line => line && now.includes(line));
  const wasLast = at === was.length - 1;
  lines.splice(next !== undefined ? now.lastIndexOf(next) : wasLast ? lines.length : at, 0, was[at]);
  return lines.join('\n');
}

/** The headings over each kind, where a task has both. */
export const STEPS_HEADING = Object.freeze({ own: 'Your steps', team: 'Team’s tasks' });
/** A team's task among the steps: its number in the plan, then its title. */
const TEAM_TASK = /^#(\d+)\s/;

/**
 * The team's tasks are the last steps, after an empty line, and are numbered from #1 with none left out, which tells
 * them from a step of the user's that starts with an issue's number.
 * @param {string | undefined} details
 * @returns {{ own: DetailLine[], team: DetailLine[] }}
 */
export function splitSteps(details) {
  const lines = detailLines(details);
  const steps = lines.filter(line => line.sub);
  const count = Number(steps.at(-1)?.text.match(TEAM_TASK)?.[1] ?? 0);
  const from = steps.length - count;
  const numbered = count > 0 && from >= 0 && steps.slice(from).every((line, i) => Number(line.text.match(TEAM_TASK)?.[1]) === i + 1);
  const apart = numbered && !lines[steps[from].at - 1]?.text.trim();
  return apart ? { own: steps.slice(0, from), team: steps.slice(from) } : { own: steps, team: [] };
}

/**
 * What a task's row counts: the team's tasks while a run has it, as the run itself does, else all its steps. Null when
 * there's nothing to count, and once the task is done (a run never ticks the user's own steps).
 * @param {{ details?: string, done?: boolean }} task
 * @param {boolean} held whether a team run has it
 * @returns {StepCount | null}
 */
export function stepCount(task, held) {
  if (task.done) return null;
  const { own, team } = splitSteps(task.details);
  const byTeam = held && team.length > 0;
  const counted = byTeam ? team : [...own, ...team];
  return counted.length ? { done: counted.filter(line => line.done).length, all: counted.length, team: byTeam } : null;
}
