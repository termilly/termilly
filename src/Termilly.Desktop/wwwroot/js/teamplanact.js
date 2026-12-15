// @ts-check
// What you do with a plan before a run starts (js/teamplan.js shows it): pick an answer to its questions, Approve with
// your answers, or Abort after one question (research/mockups/team-plan, 4).

import { confirmDialog } from './dialogs.js';
import { showToast, TOAST } from './toasts.js';
import { TEAM_ACTION } from './constants.js';
import { teamAction, planAsk } from './teamstate.js';
import { findTask, openTodo } from './todo.js';
import { PLAN_ACT, answersOf, pickAnswer, forgetPicks } from './teamplan.js';
import { SPLIT_ACT, chooseShared, splitText } from './teamshared.js';
import { CHECK_PICK, checkAnswer, pickCheck, forgetCheck } from './teamcheck.js';

/** Abort's question, and its button. */
const ABORT_BODY = "Nothing is built yet. The team's terminals close, the team branch and its worktree are removed, and the To do task is as it was before the run.";
const ABORT_LABEL = 'Abort the run';
const failed = (/** @type {Error} */ e) => showToast({ text: e.message, state: TOAST.failed });

/**
 * Abort, after one question: the run, its team branch and worktree go, and its To do task is as before.
 * @param {import('./teamstate.js').TeamRun} run
 */
export async function abortRun(run) {
  if (!await confirmDialog({ title: `Abort ${run.name}?`, body: ABORT_BODY, confirm: ABORT_LABEL })) return;
  teamAction(run.id, TEAM_ACTION.abort).catch(failed);
}

/**
 * A click on files that tasks of the plan share: your choice, or the words that ask for another split, put in the
 * plan's field. True when it was one.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {{ id: string }} plan the plan's item
 * @param {HTMLElement} button
 * @param {string} what
 * @param {(field: HTMLElement) => void} keepDraft keeps what's typed in a field
 */
function clickShared(run, plan, button, what, keepDraft) {
  if (what === TEAM_ACTION.sharedFiles) {
    chooseShared(run, plan, button).catch(failed);
    return true;
  }
  if (what !== SPLIT_ACT) return false;
  const shared = run.planShared?.[Number(button.dataset.shared)];
  const field = /** @type {HTMLInputElement | null | undefined} */ (button.closest('.tm-plan')?.querySelector(`[data-tm-text="${plan.id}"]`));
  if (!shared || !field) return true;
  field.value = splitText(shared, field.value);
  keepDraft(field);
  field.focus();
  return true;
}

/**
 * A click in the plan the page handles: a choice picked, its shared files, From To do, Approve with your answers, Abort. True when it
 * was one.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {HTMLElement} button
 * @param {string} what
 * @param {{ draftOf: (key: string) => string, keepDraft: (field: HTMLElement) => void, redraw: () => void }} page
 */
export function clickPlan(run, button, what, { draftOf, keepDraft, redraw }) {
  const plan = planAsk(run);
  if (plan && clickShared(run, plan, button, what, keepDraft)) return true;
  if (what === PLAN_ACT.pick) {
    if (plan) pickAnswer(plan, Number(button.dataset.q), button.dataset.choice ?? '');
    redraw();
    return true;
  }
  if (what === CHECK_PICK) {
    if (plan) pickCheck(plan, button.dataset.choice ?? '');
    redraw();
    return true;
  }
  if (what === PLAN_ACT.fromTodo) {
    const found = run.todo ? findTask(run.todo.task) : null;
    if (found) openTodo(found.ref, found.task.id);
    return true;
  }
  if (what === TEAM_ACTION.abort) {
    abortRun(run);
    return true;
  }
  if (what !== TEAM_ACTION.approve || !plan) return false;
  // The plan you read goes with it: one the Orchestrator replaced meanwhile isn't approved with these answers.
  teamAction(run.id, what, { item: plan.id, text: checkAnswer(run, plan), answers: answersOf(run, plan, draftOf) }).then(() => { forgetPicks(plan); forgetCheck(plan); }).catch(failed);
  return true;
}
