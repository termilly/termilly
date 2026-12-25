// @ts-check
// Which terminal is on which branch (research/mockups/worktrees, See A): a terminal in a worktree has the worktree's
// mark at its row's end, whose hover names the branch; its title bar names it too, and the window's
// status bar follows the terminal in use into its worktree. The rules are worktreeplacerules.js.

import { state, isRemote, wsById } from './store.js';
import { tabRepo, workspaceRepo } from './gitstatus.js';
import { escapeHtml } from './ui.js';
import { BRANCH_ICON, branchIcon } from './branchicon.js';
import { doneOnRow } from './worktreedone.js';
import { shortBranch, newsLine, sameFolder } from './worktreeplacerules.js';
import { branchStart } from './worksinrules.js';

/** @typedef {import('./gitstatus.js').RepoState} RepoState */

/**
 * Where a terminal works: its repository as git last said (null with git status off), whether that is a worktree,
 * and the branch. A worktree Termilly made says so itself while git hasn't been asked yet.
 * @param {Tab} tab
 */
export function placeOf(tab) {
  const repo = tabRepo(tab);
  // What Termilly made is this computer's: a shell that went to another machine is no longer in it.
  const made = isRemote(tab) ? null : tab.worktree;
  const inWorktree = repo ? !!repo.worktree : !!made;
  const branch = repo ? (repo.detached ? null : repo.branch ?? null) : made?.branch ?? null;
  return { repo, inWorktree, branch };
}

/** What the mark says of a worktree on no branch. */
const NO_BRANCH = 'Works in a worktree of its own';

/** @param {string} branch */
const hover = branch => `Works in a worktree of its own, on ${branch}`;

/**
 * The worktree's mark at a row's end, green once its work is ready; nothing for a terminal that is in none. Its hover
 * names the branch, then says that it is ready (or merged), else what is new on it.
 * @param {Tab} tab
 */
export function worktreeMarkHtml(tab) {
  const { repo, inWorktree, branch } = placeOf(tab);
  if (!inWorktree) return '';
  const done = doneOnRow(tab);
  const says = [branch ? hover(branch) : NO_BRANCH, done?.line ?? newsLine({ changed: repo?.changed, ahead: repo?.ahead })].filter(Boolean).join('\n');
  return `<span class="wt-mark${done?.ready ? ' ready' : ''}" title="${escapeHtml(says)}">${branchIcon(BRANCH_ICON.mark)}</span>`;
}

/** What Termilly's branches start with, as Settings name them: a title bar leaves it out. */
const namedStart = () => branchStart(state.settings.agents.branchNames);

/**
 * The branch a terminal's title bar names: its worktree's, short (none on a detached HEAD: the mark alone); null for a
 * terminal in no worktree.
 * @param {Tab} tab
 * @returns {{ text: string, title: string } | null}
 */
export function titleBranch(tab) {
  const { inWorktree, branch } = placeOf(tab);
  if (!inWorktree) return null;
  return branch ? { text: shortBranch(branch, namedStart()), title: hover(branch) } : { text: '', title: NO_BRANCH };
}

/**
 * The repository the window's status bar shows: the workspace's, or the worktree of it the terminal in use works in
 * (one Termilly made, so it is known to be this repository's). `base` is the workspace's own then.
 * @param {Workspace | null | undefined} ws
 * @returns {{ repo: RepoState | null, base: RepoState | null }}
 */
export function windowRepo(ws) {
  const base = workspaceRepo(ws);
  const tab = ws?.focusId ? state.tabs.get(ws.focusId) : null;
  if (!base || !tab?.worktree || tab.detached || !sameFolder(tab.worktree.repo, base.root)) return { repo: base, base: null };
  const own = tabRepo(tab);
  // Still there: a shell that moved to another worktree isn't known to be this repository's.
  return own?.worktree && sameFolder(own.root, tab.worktree.path) ? { repo: own, base } : { repo: base, base: null };
}

/** The window's repository, for the workspace on screen. */
export const shownWindowRepo = () => windowRepo(wsById(state.activeId));
