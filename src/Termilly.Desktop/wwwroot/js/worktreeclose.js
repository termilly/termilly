// @ts-check
// Closing the terminal of an agent's worktree (rules: js/worktreecloserules.js): a worktree with nothing in it (no
// commits of its own, or all of them merged, and no changed files) goes with its branch, unasked, as nothing can be
// lost. One that holds work is asked about once: kept (it stays in the Git window's list, where a terminal opens in
// it again) or removed. Terminals closed with their workspace, and worktrees other terminals still use, are kept.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { wsById, emit, on, EVENTS } from './store.js';
import { choiceDialog, CHOICE } from './dialogs.js';
import { showToast } from './toasts.js';
import { tabsIn, isBeingRemoved } from './worktree.js';
import { isSettingAside } from './worktreeaside.js';
import { ON_CLOSE, onClose, QUESTION, holds } from './worktreecloserules.js';

/**
 * Removes a closed terminal's worktree and its branch.
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {boolean} force with what isn't committed or merged
 */
async function remove(wt, force) {
  emit(EVENTS.worktreeRemoving, wt.path);
  const gone = await request(PAGE.worktreeRemove, { repo: wt.repo, path: wt.path, branch: wt.branch, deleteBranch: true, force });
  if (gone.ok) emit(EVENTS.gitChanged);
  // One that was emptied unasked says nothing when it can't go: it stays in the Git window's list.
  else if (force) showToast({ text: `The worktree couldn’t be removed: ${gone.message}` });
}

on(EVENTS.tabClosed, async closed => {
  const tab = /** @type {Tab} */ (closed);
  const wt = tab.worktree;
  // What removes a worktree itself (Clean up worktree, a merge) closes its terminals first; one set aside stays as it is.
  if (!wt || tabsIn(wt).length || isBeingRemoved(wt) || isSettingAside(wt)) return;
  const answer = await request(PAGE.worktreeWork, { repo: wt.repo, path: wt.path, branch: wt.branch, into: wt.base ?? null, ignored: true });
  const work = answer.ok ? answer.work : null;
  const what = onClose({ work, workspaceOpen: !!wsById(tab.wsId), inUse: tabsIn(wt).length > 0 });
  if (what === ON_CLOSE.remove) return void remove(wt, false);
  if (what !== ON_CLOSE.ask) return;
  const choice = await choiceDialog({ title: QUESTION.title, body: `${wt.branch}: ${holds(work)}. ${QUESTION.lost}`, keep: QUESTION.keep, danger: QUESTION.remove });
  // Not one a terminal was opened in while the question stood.
  if (choice === CHOICE.danger && !tabsIn(wt).length) remove(wt, true);
});
