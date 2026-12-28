// @ts-check
// Agents in their own git worktree (made as they open, js/worksin.js): a new branch and worktree next to the
// repository (repo.worktrees\branch), the files .worktreeinclude lists copied in. The terminal menu's "Clean up worktree…" shows whether the branch is merged and what's
// uncommitted, then closes its terminals and removes the worktree (and the branch, if you like). Worktrees.cs does
// the git work.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { state, persist, emit, EVENTS, runningAgent } from './store.js';
import { escapeHtml } from './ui.js';
import { modal, CONFIRM_DIALOG } from './dialogs.js';
import { closeTab } from './panes.js';
import { endShell } from './terminals.js';
import { find, field as fieldIn, showError } from './dom.js';

/** How long the worktree's terminals get to close before it's removed: a shell still in the folder would hold it. */
export const CLOSE_GRACE_MS = 800;
/** How long removing the worktree is shown at least, so the step can be read. */
const REMOVING_SHOWN_MS = 700;

/**
 * Marks a terminal as working in a worktree the host made, so Clean up worktree finds it.
 * @param {Tab} tab
 * @param {{ repo: string, path: string, branch: string, copied?: number }} m the worktree: the one the host made, or a closed terminal's
 */
export function markWorktree(tab, m) {
  tab.worktree = { repo: m.repo, path: m.path, branch: m.branch };
  if (m.copied) tab.worktree.copied = m.copied;
  persist();
  emit(EVENTS.tab, tab);
  return tab;
}

/**
 * Whether a terminal's agent is in a worktree made as it opened (js/worktreeopen.js) that no prompt has named yet: its
 * box still offers the folder.
 * @param {Tab} tab
 */
export const awaitsName = tab => !!tab.worktree?.unnamed && !!runningAgent(tab);

/**
 * The terminals working in a worktree.
 * @param {{ path: string }} worktree
 */
export const tabsIn = worktree => [...state.tabs.values()].filter(t => t.worktree?.path === worktree.path);

/**
 * Removes a worktree. A shell sitting in the folder would keep Windows from deleting it, so its terminals close first.
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {{ deleteBranch: boolean, force: boolean, branchMerged?: boolean }} how branchMerged: the done card merged it, so it goes even when git doesn't count it as merged (squashed)
 */
export async function removeWorktree(wt, how) {
  removing.add(wt.path);
  emit(EVENTS.worktreeRemoving, wt.path);
  try {
    for (const t of tabsIn(wt)) closeTab(t);
    await new Promise(r => setTimeout(r, CLOSE_GRACE_MS));
    return await request(PAGE.worktreeRemove, { repo: wt.repo, path: wt.path, branch: wt.branch, ...how });
  } finally {
    removing.delete(wt.path);
  }
}

/**
 * Removes a worktree whose terminal shows how far that is (the done card): only the shells end first, and the terminals
 * close once it's over, also when it couldn't be removed.
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {{ deleteBranch: boolean, force: boolean, branchMerged?: boolean }} how as removeWorktree's
 * @param {() => void} onRemoving the shells ended, and the removal starts
 */
export async function removeWorktreeShown(wt, how, onRemoving) {
  const tabs = tabsIn(wt);
  removing.add(wt.path);
  emit(EVENTS.worktreeRemoving, wt.path);
  try {
    for (const t of tabs) endShell(t);
    await new Promise(r => setTimeout(r, CLOSE_GRACE_MS));
    onRemoving();
    const [gone] = await Promise.all([
      request(PAGE.worktreeRemove, { repo: wt.repo, path: wt.path, branch: wt.branch, ...how }),
      new Promise(r => setTimeout(r, REMOVING_SHOWN_MS)),
    ]);
    return gone;
  } finally {
    for (const t of tabs) closeTab(t);
    removing.delete(wt.path);
  }
}

/** The worktrees being removed, by folder: closing their terminals is part of it. @type {Set<string>} */
const removing = new Set();

/**
 * Whether a worktree is being removed right now, so its terminals closing asks nothing more (js/worktreeclose.js).
 * @param {{ path: string }} worktree
 */
export const isBeingRemoved = worktree => removing.has(worktree.path);

/**
 * Clean up worktree: its state, then closing its terminals and removing it.
 * @param {Tab} tab
 */
export async function openCleanup(tab) {
  const wt = tab.worktree;
  if (!wt) return;
  const answer = await request(PAGE.worktreeStatus, { repo: wt.repo, path: wt.path, branch: wt.branch, into: wt.base ?? null });
  const status = answer.status;
  const lines = !answer.ok ? [`<p class="dialog-error">${escapeHtml(answer.message)}</p>`] : [
    status.merged
      ? `<p>Branch <b>${escapeHtml(wt.branch)}</b> is merged into <b>${escapeHtml(status.base)}</b>.</p>`
      : `<p>Branch <b>${escapeHtml(wt.branch)}</b> isn't merged into <b>${escapeHtml(status.base)}</b> yet.</p>`,
    status.changes ? `<p class="dialog-error">${status.changes} uncommitted change${status.changes === 1 ? '' : 's'} in the worktree will be lost.</p>` : '',
    status.exists ? '' : '<p>The worktree folder is already gone.</p>',
  ];
  const others = tabsIn(wt).length;
  return modal(CONFIRM_DIALOG, `
    <h3>Clean up worktree</h3>
    <p class="dialog-sub" title="${escapeHtml(wt.path)}">${escapeHtml(wt.path)}</p>
    ${lines.join('')}
    <label class="paste-never"><input type="checkbox" data-branch${status?.merged ? ' checked' : ''}> Delete the branch too${status && !status.merged ? ' (its commits are only on it)' : ''}</label>
    <p class="dialog-sub">${others === 1 ? 'Its terminal closes.' : `Its ${others} terminals close.`}</p>
    <p class="dialog-error" data-error hidden></p>
    <div class="dialog-actions">
      <button class="btn" data-cancel data-no-enter>Cancel</button>
      <button class="btn danger" data-ok>${status?.changes ? 'Remove anyway' : 'Remove worktree'}</button>
    </div>`, (dialog, close) => {
    const error = find(dialog, '[data-error]');
    const submit = async () => {
      const deleteBranch = fieldIn(dialog, '[data-branch]').checked;
      const m = await removeWorktree(wt, { deleteBranch, force: !!status?.changes || (deleteBranch && !status?.merged) });
      if (!m.ok) {
        showError(error, m.message);
        return;
      }
      close(true);
    };
    return { submit };
  });
}
