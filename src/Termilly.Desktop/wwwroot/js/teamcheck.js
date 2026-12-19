// @ts-check
// The check on the branch a run starts from (C#: Teams/TeamEngine.StartCheck.cs), as the plan shows it: whether it passes
// there now, and when it already fails, what the team should do about it.

import { escapeHtml } from './ui.js';
import { START_CHECK, CHECK_CHOICE, TEAM_ACTION } from './constants.js';

/** @typedef {import('./teamstate.js').TeamRun} TeamRun */

/** A click on one of the question's answers, kept by the page until you approve. */
export const CHECK_PICK = 'checkPick';
/** What was picked for each plan (by its item). @type {Map<string, string>} */
const picks = new Map();

/** Whether the plan asks about the check: it fails already, and what to do isn't decided. @param {TeamRun} run */
export const asksAboutCheck = run => run.startCheck?.state === START_CHECK.failed && !run.startCheck.choice;

/** Your answer, or the suggested one; empty when the plan doesn't ask. @param {TeamRun} run @param {{ id: string }} plan the plan's item */
export const checkAnswer = (run, plan) => (asksAboutCheck(run) ? picks.get(plan.id) ?? CHECK_CHOICE.fixFirst : '');

/** @param {{ id: string }} plan the plan's item @param {string} choice */
export const pickCheck = (plan, choice) => void picks.set(plan.id, choice);

/** Once approved, its pick goes. @param {{ id: string }} plan the plan's item */
export const forgetCheck = plan => void picks.delete(plan.id);

/**
 * What the plan's box says under the check, and how it looks.
 * @param {TeamRun} run
 * @returns {{ text: string, look: string }}
 */
export function checkFact(run) {
  if (!run.check) return { text: 'the Reviewer checks each task', look: '' };
  switch (run.startCheck?.state) {
    case START_CHECK.running: return { text: `running on ${run.baseBranch} now`, look: '' };
    case START_CHECK.passed: return { text: `passes on ${run.baseBranch} now`, look: 'tm-check-ok' };
    case START_CHECK.failed: return { text: `already fails on ${run.baseBranch}`, look: 'tm-check-bad' };
    default: return { text: 'after each task is accepted', look: '' };
  }
}

/** The question, with the end of what the check said; empty when the plan doesn't ask. @param {TeamRun} run @param {{ id: string }} plan the plan's item */
export function checkQuestionHtml(run, plan) {
  if (!asksAboutCheck(run)) return '';
  const picked = checkAnswer(run, plan);
  const answers = [CHECK_CHOICE.fixFirst, CHECK_CHOICE.without].map(c => `<button class="btn${c === picked ? ' on' : ''}" data-tm="${CHECK_PICK}" data-choice="${c}">${c}</button>`).join('');
  return `<div class="tm-pq"><div class="tm-pq-text">The check already fails on ${escapeHtml(run.baseBranch)}. What should the team do?<span class="tm-psug">Suggested: ${CHECK_CHOICE.fixFirst}</span></div><div class="tm-pq-answers">${answers}</div>
    <div class="tm-check-out">${checkSaidHtml(run)}</div></div>`;
}

/** The end of the check's output, and Check again. @param {TeamRun} run */
export const checkSaidHtml = run => `${run.startCheck?.said ? `<pre>${escapeHtml(run.startCheck.said)}</pre>` : ''}<button class="link-btn" data-tm="${TEAM_ACTION.checkAgain}">Check again</button>`;
