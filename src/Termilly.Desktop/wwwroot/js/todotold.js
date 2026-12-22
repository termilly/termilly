// @ts-check
// What an agent Implement starts is told of its task: what the user left out of it in Implement's window isn't, and what
// they added is. Pure (tests/js/todotold.test.mjs).

import { detailLines, withoutSteps } from './todolist.js';
import { GETS } from './todoplan.js';

/** @typedef {import('./todoplan.js').ImplementPlan} ImplementPlan */

/** @param {string} text */
const oneLine = text => text.replace(/\s+/g, ' ').trim();
const ENDS_IN_STOP = /[.!?]$/;

/**
 * What the user added for the agent, as its prompt says it.
 * @param {Pick<ImplementPlan, 'note'>} plan
 */
export function noteWords({ note = '' }) {
  const said = oneLine(note);
  return said ? ` I also ask: ${said}${ENDS_IN_STOP.test(said) ? '' : '.'}` : '';
}

/**
 * What the agent was told to do as the team member it is (its instructions), as its prompt says it.
 * @param {Pick<ImplementPlan, 'rules'>} plan
 */
export function rulesWords({ rules = '' }) {
  const said = oneLine(rules);
  return said ? ` Your standing instructions: ${said}${ENDS_IN_STOP.test(said) ? '' : '.'}` : '';
}

/** What's said besides the task. @param {ImplementPlan} plan */
const besides = plan => `${rulesWords(plan)}${noteWords(plan)}`;

/**
 * A task as its plan hands it to an agent, and what's said besides. A step keeps its task's details, as they number it; the
 * rest of them is then said with it, unless that's left out.
 * @param {TodoTask} task
 * @param {ImplementPlan} plan
 * @param {{ at: number }} [sub] the step it's on
 * @returns {{ task: TodoTask, more: string }}
 */
export function toldOf(task, plan, sub) {
  const { gets } = plan;
  if (!gets) return { task, more: besides(plan) };
  const rest = gets.includes(GETS.more);
  const files = gets.includes(GETS.files) ? task.files : [];
  if (!sub) return { task: { ...task, details: rest ? task.details : withoutSteps(task.details), files }, more: besides(plan) };
  const whole = rest ? oneLine(detailLines(task.details).filter(line => line.at !== sub.at).map(line => line.text).join(' ')) : '';
  return { task: { ...task, files }, more: `${whole ? ` The rest of the task, for you to know: ${whole}.` : ''}${besides(plan)}` };
}
