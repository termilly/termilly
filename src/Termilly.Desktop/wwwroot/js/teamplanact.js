// @ts-check
// What you do with a plan before a run starts (js/teamplan.js shows it): pick an answer to its questions, Approve with
// your answers, or Abort after one question (research/mockups/team-plan, 4).

import { confirmDialog } from './dialogs.js';
import { showToast, TOAST } from './toasts.js';
import { TEAM_ACTION } from './constants.js';
import { teamAction } from './teamstate.js';
import { PLAN_ACT, answersOf, pickAnswer, forgetPicks } from './teamplan.js';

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
 * A click in the plan the page handles: a choice picked, Approve with your answers, Abort. True when it was one.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {HTMLElement} button
 * @param {string} what
 * @param {{ draftOf: (key: string) => string, redraw: () => void }} page
 */
export function clickPlan(run, button, what, { draftOf, redraw }) {
  if (what === PLAN_ACT.pick) {
    pickAnswer(run, Number(button.dataset.q), button.dataset.choice ?? '');
    redraw();
    return true;
  }
  if (what === TEAM_ACTION.abort) {
    abortRun(run);
    return true;
  }
  if (what !== TEAM_ACTION.approve) return false;
  teamAction(run.id, what, { answers: answersOf(run, draftOf) }).then(() => forgetPicks(run)).catch(failed);
  return true;
}
