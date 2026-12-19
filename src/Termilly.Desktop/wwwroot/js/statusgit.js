// @ts-check
// A repository in a status bar, the same in a terminal's (statusbar.js) and the window's (windowbar.js): what is to
// push and pull, its folder's name, and the branch, which opens the branch picker.

import { repoTitle, DETACHED_LABEL } from './gitstatus.js';
import { escapeHtml, ICONS } from './ui.js';

/** @typedef {import('./gitstatus.js').RepoState} RepoState */

/** The chevron after a picker's item: it opens upwards, over the terminal. */
export const CHEVRON_UP = '<svg class="chev" viewBox="0 0 8 8"><path d="M1.5 5.5L4 3l2.5 2.5"/></svg>';

/** What the branch's button is called (data-sb), for the click that opens the branch picker. */
export const BRANCH_ITEM = 'branch';

/** The last name of a path. @param {string} path */
export const folderName = path => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

/**
 * How the branch stands against its upstream (↑2 ↓1), or nothing when it's level.
 * @param {RepoState} repo
 */
export function aheadBehindHtml(repo) {
  const ab = `${repo.ahead ? `↑${repo.ahead}` : ''}${repo.ahead && repo.behind ? ' ' : ''}${repo.behind ? `↓${repo.behind}` : ''}`;
  return ab ? `<span class="sb-item sb-ab" title="${escapeHtml(`${repo.ahead ?? 0} to push, ${repo.behind ?? 0} to pull`)}">${ab}</span>` : '';
}

/**
 * The branch, with a dot while there are uncommitted changes: a button (BRANCH_ITEM) for the branch picker.
 * @param {RepoState} repo
 */
export function branchHtml(repo) {
  const name = repo.detached ? DETACHED_LABEL : repo.branch ?? '?';
  return `<button class="sb-item sb-branch" data-sb="${BRANCH_ITEM}" title="${escapeHtml(`${repoTitle(repo)}\nClick to switch branches`)}">${ICONS.git}<span class="sb-branch-name">${escapeHtml(name)}</span>${repo.changed ? '<i class="sb-dirty"></i>' : ''}${CHEVRON_UP}</button>`;
}

/**
 * The whole git part: to push and pull, the repository's folder name, and the branch.
 * @param {RepoState} repo
 */
export function repoHtml(repo) {
  return `${aheadBehindHtml(repo)}<span class="sb-sep"></span><span class="sb-item sb-repo" title="${escapeHtml(repo.root)}">${escapeHtml(folderName(repo.root))}</span><span class="sb-sep"></span>${branchHtml(repo)}`;
}
