// @ts-check
// Who does each of a run's tasks and who approved it, by name: a specialist by its own, never taken for the team's
// Builder, Designer or Reviewer. Only names and agents; the pages draw them.

import { TEAM_ROLE, TEAM_TASK_STATE } from './constants.js';

/** @typedef {import('./teamstate.js').TeamRun} TeamRun */
/** @typedef {import('./teamstate.js').RunTask} RunTask */

/** The team's own member of a role, not a specialist that works as it. @param {TeamRun} run @param {string} role */
export const teamMember = (run, role) => run.members.find(m => m.role === role && !m.specialist) ?? null;

/** Whether a row of the plan is a specialist's review of another task. @param {RunTask} t */
export const isReview = t => t.role === TEAM_ROLE.reviewer;

/** "after #1, #2", or "reviews #1" for a review; empty when it waits for none. @param {RunTask} t */
export const afterText = t => (t.after.length ? `${isReview(t) ? 'reviews' : 'after'} ${t.after.map(n => `#${n}`).join(', ')}` : '');

/**
 * Who a task goes to, and the agents that may do it: the team's Builders can run on different ones.
 * @param {TeamRun} run @param {RunTask} t
 */
export function doerOf(run, t) {
  // As the host gives it: a design goes to a Builder in a team without a Designer.
  const role = t.role === TEAM_ROLE.designer && teamMember(run, TEAM_ROLE.designer) ? TEAM_ROLE.designer : TEAM_ROLE.builder;
  const doers = run.members.filter(m => (t.who ? m.specialist && m.name === t.who : !m.specialist && m.role === role));
  return { name: t.who ?? (role === TEAM_ROLE.designer ? 'Designer' : 'Builder'), agents: [...new Set(doers.map(m => m.agent))] };
}

/** The states a task is in only once everyone reviewing it approved. @type {readonly string[]} */
const REVIEWED = [TEAM_TASK_STATE.approved, TEAM_TASK_STATE.landing, TEAM_TASK_STATE.landed];

/**
 * Everyone who approved a task: the team's Reviewer, then each specialist given a review of it. Nobody while it waits
 * for a review or went back, nor for a design, which you pick yourself.
 * @param {TeamRun} run @param {RunTask} t
 */
export function approversOf(run, t) {
  if (t.role === TEAM_ROLE.designer || !REVIEWED.includes(t.state)) return [];
  const team = teamMember(run, TEAM_ROLE.reviewer);
  const specialists = run.tasks.filter(row => isReview(row) && row.after.includes(t.number)).map(row => ({ name: row.who ?? '', specialist: true }));
  return [...(team ? [{ name: team.name, specialist: false }] : []), ...specialists];
}

/** "A", "A and B", "A, B and C". @param {string[]} words */
export const andList = words => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0] ?? '');
