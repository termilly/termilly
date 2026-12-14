// @ts-check
// Cancel run, from a run's bar (js/teamrunbar.js) once its tasks are being built: after one question the run goes as
// Delete run does from its row's menu, and what it built stays on the team branch.

import { confirmDialog } from './dialogs.js';
import { showToast, TOAST } from './toasts.js';
import { TEAM_ACTION } from './constants.js';
import { teamAction } from './teamstate.js';
import { CANCEL_RUN_LABEL } from './teamrunbar.js';

/** Cancel's question, and the button that leaves the run at work ("Cancel" there would read as the deed). */
const CANCEL_BODY = 'Its terminals close and it leaves the list. The team branch and its worktrees stay.';
const KEEP_LABEL = 'Keep the run';

/**
 * Cancels a run once you've said so; says why not when the host refuses.
 * @param {import('./teamstate.js').TeamRun} run
 */
export async function cancelRun(run) {
  if (!await confirmDialog({ title: `Cancel ${run.name}?`, body: CANCEL_BODY, confirm: CANCEL_RUN_LABEL, cancel: KEEP_LABEL })) return;
  teamAction(run.id, TEAM_ACTION.delete).catch((/** @type {Error} */ e) => showToast({ text: e.message, state: TOAST.failed }));
}
