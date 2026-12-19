// @ts-check
// Clean up branches, from the Git window's Branches tab (js/gitwindow.js): the branches whose work is done (merged, or
// gone from the remote) and the long untouched ones, grouped by why they're offered. It deletes the ones ticked and keeps
// each one's place first (a branch backup, gitlocal.js), so Undo puts them all back; on a server there are no backups.

import { PAGE } from './protocol.js';
import { PRUNE_REASON } from './constants.js';
import { escapeHtml, ICONS } from './ui.js';
import { modal, CONFIRM_DIALOG } from './dialogs.js';
import { find, showError, targetOf } from './dom.js';
import { toastHere, TOAST, UNDO } from './toasts.js';
import { dayText } from './util.js';

/** @typedef {{ name: string, reasons: string[], lastDate: string, unmerged: number, worktree: string | null }} PruneCandidate */
/** @typedef {{ name: string, hint: string, open: boolean, branches: PruneCandidate[] }} PruneGroup */
/** @typedef {import('./gitcleanup.js').CleanupContext} CleanupContext */

/** The dialog's class (dialogs.js). */
const PRUNE_DIALOG = 'git-prune';
/** The groups, as they're listed. */
const GROUPS = Object.freeze([
  { reason: PRUNE_REASON.merged, name: 'Merged', hint: 'Nothing is lost' },
  { reason: PRUNE_REASON.gone, name: 'Gone from the remote', hint: '' },
  { reason: PRUNE_REASON.old, name: 'No commits for 3 months', hint: '' },
]);
/** Which of a branch's reasons puts it in its group: the first of these it has. */
const FIRST_REASON = Object.freeze([PRUNE_REASON.gone, PRUNE_REASON.merged, PRUNE_REASON.old]);
const SELECT = Object.freeze({ all: 'Select all', none: 'Deselect all', group: 'Select', groupNone: 'Deselect' });
/** The dialog's parts. */
const PART = Object.freeze({ group: '.gw-prune-group', rows: '.gw-prune-rows', fold: '.gw-prune-fold', all: '[data-all]', pick: '[data-pick]', ok: '[data-ok]', error: '[data-error]' });

/** @param {number} n */
const branchCount = n => `${n} branch${n === 1 ? '' : 'es'}`;
/** The Delete button's words. @param {number} n how many are ticked */
export const deleteLabel = n => (n ? `Delete ${branchCount(n)}` : 'Delete');

/**
 * The branches by why they're offered, each in one group. The long untouched ones start folded, unless they're all there is.
 * @param {PruneCandidate[]} list
 * @returns {PruneGroup[]}
 */
export function pruneGroups(list) {
  const groups = GROUPS.map(({ reason, name, hint }) => ({
    name, hint, open: reason !== PRUNE_REASON.old, branches: list.filter(b => FIRST_REASON.find(r => b.reasons.includes(r)) === reason),
  })).filter(g => g.branches.length);
  if (groups.length === 1) groups[0].open = true;
  return groups;
}

/** A branch's line: ticked unless it has commits that are nowhere else. @param {PruneCandidate} b */
function branchHtml(b) {
  const name = escapeHtml(b.name);
  const own = b.unmerged ? `<span class="gw-prune-own">${b.unmerged} commit${b.unmerged === 1 ? '' : 's'} only here</span>` : '';
  return `<label class="gw-prune-row" title="${name}"><input type="checkbox" value="${name}"${b.unmerged ? '' : ' checked'}><span class="check">${ICONS.tick}</span>`
    + `<span class="gw-prune-name">${name}</span>${own}<span class="gw-prune-date">${dayText(Date.parse(b.lastDate))}</span></label>`;
}

/** @param {PruneGroup} g */
export const groupHtml = g => `<div class="gw-prune-group"><div class="gw-prune-head">
    <button class="gw-prune-fold" aria-expanded="${g.open}" data-no-enter>${ICONS.chevronRight}<b>${g.name}</b><span>${g.branches.length}</span><span class="gw-prune-hint">${g.hint}</span></button>
    <button class="link-btn" data-pick data-no-enter></button></div>
  <div class="gw-prune-rows"${g.open ? '' : ' hidden'}>${g.branches.map(branchHtml).join('')}</div></div>`;

/**
 * What the branches are compared with, and whether a deleted one can come back.
 * @param {string} base
 * @param {boolean} remote whether the repository is on a server, where no backups are kept
 */
export const pruneSub = (base, remote) => `Compared with ${base}. ${remote
  ? 'On a server, deleted branches can\'t be put back.'
  : 'Deleted branches stay in Local history for 30 days, and Undo puts them back.'}`;

/** @param {ParentNode} el @returns {HTMLInputElement[]} */
const boxesIn = el => [...el.querySelectorAll('input')];
/** @param {ParentNode} el */
const allTicked = el => boxesIn(el).every(box => box.checked);

/** The buttons' words, from what's ticked. @param {HTMLElement} dialog */
function drawPicked(dialog) {
  const ticked = boxesIn(dialog).filter(box => box.checked).length;
  for (const group of dialog.querySelectorAll(PART.group)) find(group, PART.pick).textContent = allTicked(group) ? SELECT.groupNone : SELECT.group;
  find(dialog, PART.all).textContent = allTicked(dialog) ? SELECT.none : SELECT.all;
  const ok = /** @type {HTMLButtonElement} */ (find(dialog, PART.ok));
  ok.textContent = deleteLabel(ticked);
  ok.disabled = !ticked;
}

/** Folds or opens a group. @param {Element} group @param {boolean} open */
function setOpen(group, open) {
  find(group, PART.rows).hidden = !open;
  find(group, PART.fold).setAttribute('aria-expanded', String(open));
}

/** A click on Select, Deselect or a group's arrow. Select opens what it ticks, so nothing is deleted unseen. @param {HTMLElement} dialog @param {Element} target */
function listClicked(dialog, target) {
  const group = target.closest(PART.group);
  if (group && target.closest(PART.fold)) return setOpen(group, !!find(group, PART.rows).hidden);
  const within = target.closest(PART.all) ? dialog : target.closest(PART.pick) ? group : null;
  if (!within) return;
  const tick = !allTicked(within);
  for (const box of boxesIn(within)) box.checked = tick;
  if (tick) for (const g of group ? [group] : dialog.querySelectorAll(PART.group)) setOpen(g, true);
  drawPicked(dialog);
}

/**
 * Undo for a clean-up: each branch back where it was.
 * @param {CleanupContext} ctx
 * @param {string[]} backups
 */
async function putBranchesBack(ctx, backups) {
  try {
    for (const id of backups) await ctx.ask(PAGE.gitviewBackupRestore, { root: ctx.root, id });
    await ctx.refresh();
  } catch (e) {
    ctx.showError(/** @type {Error} */ (e).message);
  }
}

/** @param {PruneCandidate[]} list */
const listHtml = list => (list.length
  ? `<div class="gw-prune-bar"><button class="link-btn" data-all data-no-enter></button></div><div class="gw-prune-list">${pruneGroups(list).map(groupHtml).join('')}</div>`
  : '<p>Nothing to clean up: every branch has work of its own.</p>');

/**
 * Clean up branches: the candidates, ticked when their work is done, and Delete for the ones ticked, with Undo.
 * @param {CleanupContext} ctx
 */
export async function openPrune(ctx) {
  /** @type {{ base: string | null, branches: PruneCandidate[] }} */
  let found;
  try {
    found = await ctx.ask(PAGE.gitviewPruneCandidates, { root: ctx.root });
  } catch (e) {
    return ctx.showError(/** @type {Error} */ (e).message);
  }
  const list = found.branches;
  return modal(`${CONFIRM_DIALOG} ${PRUNE_DIALOG}`, `<h3>Clean up branches</h3>
    ${found.base ? `<p class="dialog-sub">${escapeHtml(pruneSub(found.base, ctx.remote))}</p>` : ''}
    ${listHtml(list)}
    <p class="dialog-error" data-error hidden></p>
    <div class="dialog-actions">${list.length ? `<span class="gw-prune-total">Total: ${branchCount(list.length)}</span>` : ''}<button class="btn" data-cancel data-no-enter>Cancel</button><button class="btn danger" data-ok disabled>Delete</button></div>`,
  (dialog, close) => {
    if (list.length) drawPicked(dialog);
    dialog.addEventListener('change', () => drawPicked(dialog));
    dialog.addEventListener('click', e => listClicked(dialog, targetOf(e)));
    return { submit: () => deleteTicked(ctx, dialog, close) };
  });
}

/**
 * @param {CleanupContext} ctx
 * @param {HTMLElement} dialog
 * @param {(result: boolean) => void} close
 */
async function deleteTicked(ctx, dialog, close) {
  const picked = boxesIn(dialog).filter(box => box.checked).map(box => box.value);
  if (!picked.length) return showError(find(dialog, PART.error), 'Tick the branches to delete.');
  try {
    const { deleted, backups } = await ctx.ask(PAGE.gitviewPruneBranches, { root: ctx.root, branches: picked });
    close(true);
    await ctx.refresh();
    toastHere({
      text: `Deleted ${branchCount(deleted.length)}`, state: TOAST.done,
      action: backups.length ? { label: UNDO, run: () => putBranchesBack(ctx, backups) } : undefined,
    });
  } catch (e) {
    showError(find(dialog, PART.error), /** @type {Error} */ (e).message);
  }
}
