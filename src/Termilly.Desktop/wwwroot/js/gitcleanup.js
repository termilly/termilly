// @ts-check
// The repository's worktrees in the Git window's Branches tab (js/gitwindow.js): one per agent task, often, each to open a
// terminal in or remove. Clean up branches is js/gitprune.js.

import { PAGE } from './protocol.js';
import { escapeHtml } from './ui.js';
import { emit, EVENTS } from './store.js';
import { confirmDialog } from './dialogs.js';
import { newTab, closeTab } from './panes.js';
import { tabsIn, CLOSE_GRACE_MS } from './worktree.js';
import { toastHere, TOAST } from './toasts.js';

/**
 * A worktree of the repository, as the host lists it.
 * @typedef {{ path: string, branch: string | null, head: string, main: boolean, current: boolean, changes: number,
 *   locked: boolean, prunable: boolean }} Worktree
 */
/**
 * What tidying up works with from the window.
 * @typedef {import('./gitlocal.js').LocalContext} CleanupContext
 */

/** The Branches tab's worktree rows' kind. */
export const WORKTREE_ITEM = 'worktree';

/** @param {string} path */
const folderName = path => path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? path;

/**
 * A worktree's row in the Branches tab.
 * @param {Worktree} w
 * @param {number} i
 * @param {boolean} selected
 */
export function worktreeRowHtml(w, i, selected) {
  const what = [w.current ? 'this one' : w.main ? 'main' : '', w.changes ? `${w.changes} uncommitted` : '', w.prunable ? 'folder gone' : '']
    .filter(Boolean).join(' · ');
  return `<div class="cw-row gw-commit${selected ? ' selected' : ''}" data-i="${i}" role="option" title="${escapeHtml(w.path)}">`
    + `<span class="gw-commit-main"><span class="gw-subject">${escapeHtml(folderName(w.path))}</span>${w.branch ? `<span class="gw-ref">${escapeHtml(w.branch)}</span>` : ''}</span>`
    + `<span class="gw-commit-meta"><span class="gw-hash">${escapeHtml(w.head.slice(0, 7))}</span><span>${escapeHtml(what)}</span></span></div>`;
}

/**
 * A worktree on the right: where it is, and its buttons.
 * @param {Worktree} w
 * @param {boolean} remote whether it's on a server
 */
export function worktreeHtml(w, remote) {
  const remove = w.main || w.current ? '' : '<button class="btn small danger-outline" data-wt-remove>Remove worktree</button>';
  // A server's folder opens in a terminal on that server, from its own terminal: not from here.
  const terminal = remote ? '' : '<button class="btn small" data-wt-terminal>Open terminal here</button>';
  return `<div class="gw-commit-info"><div class="gw-commit-subject">${escapeHtml(folderName(w.path))}</div>`
    + `<div class="gw-commit-facts"><span>${escapeHtml(w.path)}</span>${w.branch ? `<span>on ${escapeHtml(w.branch)}</span>` : ''}`
    + `<span>${w.changes ? `${w.changes} uncommitted change${w.changes === 1 ? '' : 's'}` : 'No uncommitted changes'}</span></div>`
    + `<div class="gw-commit-facts">${terminal}${remove}</div></div>`;
}

/**
 * Removes a worktree after asking: its terminals close first (a shell in the folder would hold it), and changes in
 * it are kept in local history before they go.
 * @param {Worktree} w
 * @param {CleanupContext} ctx
 */
async function removeWorktree(w, ctx) {
  // Termilly's terminals in it are this computer's; local history too.
  const terminals = ctx.remote ? [] : tabsIn(w);
  const changes = `${w.changes} uncommitted change${w.changes === 1 ? '' : 's'}`;
  const body = [
    w.changes ? (ctx.remote ? `Its ${changes} will be lost.` : `Its ${changes} ${w.changes === 1 ? 'is' : 'are'} kept in Local history first.`) : '',
    terminals.length ? `${terminals.length === 1 ? 'Its terminal closes' : `Its ${terminals.length} terminals close`}.` : '',
    w.branch ? `The branch ${w.branch} stays.` : '',
  ].filter(Boolean).join(' ');
  if (!await confirmDialog({ title: `Remove the worktree ${folderName(w.path)}?`, body, confirm: 'Remove worktree' })) return;
  if (!ctx.remote) emit(EVENTS.worktreeRemoving, w.path);
  for (const t of terminals) closeTab(t);
  if (terminals.length) await new Promise(r => setTimeout(r, CLOSE_GRACE_MS));
  try {
    await ctx.ask(PAGE.gitviewWorktreeRemove, { root: ctx.root, path: w.path, force: w.changes > 0 });
    toastHere({ text: `Removed the worktree ${folderName(w.path)}`, state: TOAST.done });
    await ctx.refresh();
  } catch (e) {
    ctx.showError(/** @type {Error} */ (e).message);
  }
}

/**
 * A worktree's buttons on the right; true when the click was one.
 * @param {Element} t what was clicked
 * @param {Worktree | null | undefined} w
 * @param {CleanupContext} ctx
 */
export function worktreeClicked(t, w, ctx) {
  if (!w) return false;
  if (t.closest('[data-wt-terminal]') && !ctx.remote) return newTab({ cwd: w.path }), true;
  if (t.closest('[data-wt-remove]')) return removeWorktree(w, ctx), true;
  return false;
}
