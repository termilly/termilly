// @ts-check
// Closing the terminal of an agent's worktree (rules: js/worktreecloserules.js): a worktree with nothing in it (no
// commits of its own, or all of them merged, and no changed files) goes with its branch, unasked, as nothing can be
// lost. One that holds work is asked about once: kept (it stays in the Git window's list, where a terminal opens in
// it again) or removed. Terminals closed with their workspace, and worktrees other terminals still use, are kept.
// One the user closes by hand asks before it closes: what to clean up, or everything left as it is.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { state, wsById, tabTitle, emit, on, EVENTS } from './store.js';
import { choiceDialog, modal, CHOICE, CONFIRM_DIALOG } from './dialogs.js';
import { find, field } from './dom.js';
import { escapeHtml } from './ui.js';
import { closeTab, setCloser } from './panes.js';
import { showToast } from './toasts.js';
import { tabsIn, isBeingRemoved, CLOSE_GRACE_MS } from './worktree.js';
import { isSettingAside } from './worktreeaside.js';
import { ON_CLOSE, onClose, QUESTION, CLOSING, holds, asksFirst, parts, holdsMore, removalOf } from './worktreecloserules.js';
import { SECOND_MS } from './util.js';

/** @typedef {import('./worktreecloserules.js').Held} Held */
/** @typedef {{ folder: boolean, branch: boolean }} Picked what was ticked */

/** How long Close waits for git to say what a worktree holds; past it the terminal closes and everything stays. */
const LOOK_MS = 5 * SECOND_MS;

/** The class of a dialog’s main button. */
const PRIMARY = 'primary';

/** The terminals whose close was asked about already, or is being: nothing more is asked. @type {WeakSet<Tab>} */
const asked = new WeakSet();

/** Whether the user was asked what becomes of a closed terminal’s worktree. @param {Tab} tab */
export const wasAsked = tab => asked.has(tab);

/**
 * Removes a closed terminal's worktree.
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {{ deleteBranch: boolean, force: boolean, branchMerged?: boolean }} how force: with what isn't committed or merged
 * @param {boolean} says whether the user is told when it can't go
 */
async function remove(wt, how, says) {
  emit(EVENTS.worktreeRemoving, wt.path);
  const gone = await request(PAGE.worktreeRemove, { repo: wt.repo, path: wt.path, branch: wt.branch, ...how });
  if (gone.ok) emit(EVENTS.gitChanged);
  // One that was emptied unasked says nothing when it can't go: it stays in the Git window's list.
  else if (says) showToast({ text: `The worktree couldn’t be removed: ${gone.message}` });
}

/** What a worktree holds; null when git can't say. @param {NonNullable<Tab['worktree']>} wt @returns {Promise<Held | null>} */
async function look(wt) {
  const answer = await request(PAGE.worktreeWork, { repo: wt.repo, path: wt.path, branch: wt.branch, into: wt.base ?? null, ignored: true });
  return answer.ok ? answer.work : null;
}

on(EVENTS.tabClosed, async closed => {
  const tab = /** @type {Tab} */ (closed);
  const wt = tab.worktree;
  // What removes a worktree itself (Clean up worktree, a merge) closes its terminals first; one set aside stays as it is.
  if (!wt || tabsIn(wt).length || isBeingRemoved(wt) || isSettingAside(wt) || asked.has(tab)) return;
  const work = await look(wt);
  const what = onClose({ work, workspaceOpen: !!wsById(tab.wsId), inUse: tabsIn(wt).length > 0 });
  if (what === ON_CLOSE.remove) return void remove(wt, { deleteBranch: true, force: false }, false);
  if (what !== ON_CLOSE.ask || !work) return;
  const choice = await choiceDialog({ title: QUESTION.title, body: `${wt.branch}: ${holds(work)}. ${QUESTION.lost}`, keep: QUESTION.keep, danger: QUESTION.remove });
  // Not one a terminal was opened in while the question stood.
  if (choice === CHOICE.danger && !tabsIn(wt).length) remove(wt, { deleteBranch: true, force: true }, true);
});

/** @param {'folder' | 'branch'} name @param {{ says: string, ticked: boolean }} part */
const partHtml = (name, { says, ticked }) => `<label class="dialog-check wt-part"><input type="checkbox" name="${name}"${ticked ? ' checked' : ''}><span>${CLOSING[name]}<small>${escapeHtml(says)}</small></span></label>`;

/**
 * Asks what to clean up; null is Cancel. The branch can only go with the worktree, as git keeps one that is checked out.
 * @param {Tab} tab
 * @param {string} branch
 * @param {Held} work
 * @returns {Promise<Picked | null>}
 */
function askParts(tab, branch, work) {
  const part = parts(work);
  return modal(CONFIRM_DIALOG, `
    <h3>Close “${escapeHtml(tabTitle(tab))}”?</h3>
    <p class="dialog-sub">It works in a worktree, on ${escapeHtml(branch)}. ${CLOSING.body}</p>
    ${partHtml('folder', part.folder)}${partHtml('branch', part.branch)}
    <div class="dialog-actions"><button class="btn" data-cancel data-no-enter>Cancel</button><button class="btn" data-ok autofocus></button></div>`, (dialog, close) => {
    const folder = field(dialog, '[name="folder"]'), its = field(dialog, '[name="branch"]'), ok = find(dialog, '[data-ok]');
    const show = () => {
      ok.textContent = folder.checked ? CLOSING.clean : CLOSING.leave;
      ok.classList.toggle('danger', folder.checked);
      ok.classList.toggle(PRIMARY, !folder.checked);
    };
    folder.addEventListener('change', () => { if (!folder.checked) its.checked = false; show(); });
    its.addEventListener('change', () => { if (its.checked) folder.checked = true; show(); });
    show();
    return { submit: () => close({ folder: folder.checked, branch: its.checked }) };
  });
}

/**
 * Removes what was ticked once the terminal's shell let go of the folder, unless there is new work in it by then.
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {Held} seen what the question said it holds
 * @param {boolean} branch the branch too
 */
async function cleanUp(wt, seen, branch) {
  await new Promise(r => setTimeout(r, CLOSE_GRACE_MS));
  const now = await look(wt);
  if (tabsIn(wt).length) return;
  if (!now || holdsMore(now, seen)) return void showToast({ text: 'The worktree stays, as its work may have changed since you were asked.' });
  await remove(wt, removalOf(seen, branch), true);
}

/** @param {Tab} tab @param {NonNullable<Tab['worktree']>} wt */
async function askThenClose(tab, wt) {
  const work = await Promise.race([look(wt), new Promise(r => setTimeout(() => r(null), LOOK_MS))]);
  if (!state.tabs.has(tab.id)) return;
  if (!asksFirst({ work, unnamed: !!wt.unnamed })) {
    // An empty one no prompt was sent in goes as before, and one git says nothing of stays.
    if (work?.exists) asked.delete(tab);
    return closeTab(tab);
  }
  const picked = await askParts(tab, wt.branch, work);
  if (!picked || !state.tabs.has(tab.id)) return void asked.delete(tab);
  // As it is now: its branch may have got its name from a prompt meanwhile.
  const its = tab.worktree ?? wt;
  closeTab(tab);
  if (picked.folder) await cleanUp(its, work, picked.branch);
}

/**
 * Closes a terminal the user asked to close. One alone in its worktree asks first what to clean up.
 * @param {Tab} tab
 */
export function closeAsking(tab) {
  const wt = tab.worktree;
  if (!wt || tabsIn(wt).length > 1 || isBeingRemoved(wt)) return closeTab(tab);
  if (asked.has(tab)) return;
  asked.add(tab);
  void askThenClose(tab, wt);
}
// The panes' own closes: a tab's x and middle click, and a detached window's Close.
setCloser(closeAsking);
