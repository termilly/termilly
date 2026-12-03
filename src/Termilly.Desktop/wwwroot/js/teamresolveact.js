// @ts-check
// Clicks in a team run's Resolve conflicts block (js/teamresolve.js draws it): your branch merged into the team branch
// and the Git window opened on the team's folder, the merge commit checked, or undone.

import { TEAM_ACTION } from './constants.js';
import { emit, EVENTS } from './store.js';
import { showToast, TOAST } from './toasts.js';
import { teamAction } from './teamstate.js';
import { RESOLVE_ACT } from './teamresolve.js';

/** @typedef {import('./teamstate.js').TeamRun} TeamRun */

/** The Git window's tab with the conflicts. */
const CHANGES_TAB = 'changes';

/** @param {TeamRun} run */
const openGit = run => emit(EVENTS.openGit, { folder: run.landingFolder, show: CHANGES_TAB });

/**
 * A click in the resolve block; true when it was one.
 * @param {TeamRun} run
 * @param {string} what
 */
export function clickResolve(run, what) {
  const failed = (/** @type {Error} */ e) => showToast({ text: e.message, state: TOAST.failed });
  if (what === RESOLVE_ACT.openGit) {
    openGit(run);
    return true;
  }
  if (what === TEAM_ACTION.resolveConflicts) {
    teamAction(run.id, what).then(() => openGit(run)).catch(failed);
    return true;
  }
  if (what !== TEAM_ACTION.mergeCommitted && what !== TEAM_ACTION.undoMergeCommit) return false;
  teamAction(run.id, what).catch(failed);
  return true;
}
