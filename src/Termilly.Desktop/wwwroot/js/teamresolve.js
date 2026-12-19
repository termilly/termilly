// @ts-check
// Resolve conflicts from a team run's summary (#113, research/mockups/merge-conflicts): when the team branch conflicts
// with yours, your branch is merged into it in the team's folder and the Git window opens there to settle them. Once
// the merge is committed the check runs on it; a failed check keeps Merge into your branch off, with Undo the merge
// commit.

import { TEAM_ACTION } from './constants.js';
import { escapeHtml } from './ui.js';

/** @typedef {import('./teamstate.js').TeamRun} TeamRun */

/** A click the page does itself: the Git window opened on the team's folder. */
export const RESOLVE_ACT = Object.freeze({ openGit: 'resolveOpenGit' });
/** Conflicted files named before "and N more". */
const FILES_NAMED = 4;

/**
 * Whether Merge into your branch is held: the conflicts are being settled, or the check runs or failed on the merge
 * commit.
 * @param {TeamRun} run
 */
export const mergeHeld = run => !!run.resolve && (!run.resolve.commit || run.resolve.checking || run.resolve.checkFailed != null);

/** @param {string[]} files */
function filesText(files) {
  const named = files.slice(0, FILES_NAMED).map(f => `<code>${escapeHtml(f)}</code>`).join(', ');
  return files.length > FILES_NAMED ? `${named} and ${files.length - FILES_NAMED} more` : named;
}

/**
 * Under Merge into your branch: the conflicts and Resolve conflicts; then where that stands.
 * @param {TeamRun} run
 */
export function resolveHtml(run) {
  const resolve = run.resolve;
  const base = escapeHtml(run.baseBranch);
  const button = (/** @type {string} */ act, /** @type {string} */ label, primary = false, title = '') =>
    `<button class="btn small${primary ? ' primary' : ''}" data-tm="${act}"${title ? ` title="${escapeHtml(title)}"` : ''}>${label}</button>`;
  if (resolve?.checking) return `<div class="tm-resolve"><p>Checking the merge commit with <code>${escapeHtml(run.check)}</code></p></div>`;
  if (resolve?.checkFailed != null) {
    return `<div class="tm-resolve failed"><p>The check failed after the merge commit, so Merge into ${base} stays off.</p>`
      + `<pre class="tm-resolve-out">${escapeHtml(resolve.checkFailed)}</pre>`
      + `<div class="tm-fin-acts">${button(TEAM_ACTION.undoMergeCommit, 'Undo the merge commit')}</div></div>`;
  }
  if (resolve && !resolve.commit) {
    return `<div class="tm-resolve"><p>Settle the conflicts in the Git window, then Commit the merge there.</p><div class="tm-fin-acts">`
      + button(RESOLVE_ACT.openGit, 'Open the Git window', true)
      + button(TEAM_ACTION.mergeCommitted, 'Check the merge commit', false, 'When you committed the merge yourself') + '</div></div>';
  }
  const merge = run.summary?.merge;
  if (!merge || merge.ok || !merge.files?.length) return '';
  return `<div class="tm-resolve"><p>Conflicts in ${filesText(merge.files)}</p><div class="tm-fin-acts">`
    + button(TEAM_ACTION.resolveConflicts, 'Resolve conflicts', true, `Merges ${run.baseBranch} into ${run.teamBranch} in the team's folder and opens the Git window there`)
    + '</div></div>';
}
