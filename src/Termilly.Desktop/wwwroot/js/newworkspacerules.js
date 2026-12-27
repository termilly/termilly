// @ts-check
// New workspace's repository choices, as rules (js/newworkspacesource.js draws and acts on them): where its folder
// comes from, the name a repository's address gives, where a clone goes, and the branches worktrees can start from.
// No DOM.

/** What the page, the dialog, the menus' entry and the page's row in the sidebar are called. */
export const NEW_WORKSPACE = 'New workspace';
/** Where terminals open in a workspace with no folder of its own. */
export const USER_FOLDER = 'Your user folder';

/** Where a new workspace's folder comes from: one on this computer, or a repository cloned for it. */
export const SOURCE = Object.freeze({ folder: 'folder', clone: 'clone' });
export const SOURCE_LABEL = Object.freeze({ [SOURCE.folder]: 'A folder on this computer', [SOURCE.clone]: 'Clone from Git' });

/** The create button's words, by source, and while a clone runs. */
export const CREATE_LABEL = Object.freeze({ [SOURCE.folder]: 'Create workspace', [SOURCE.clone]: 'Clone and create' });
/**
 * What New workspace knows of the folder: source: SOURCE; workIn: WORKS_IN (js/worksinrules.js); repo: REPO_STATE, of the folder or address
 * named; cloning: the folder a clone is going into; background: the dialog closed and left it running; taken: the
 * folder it would go into has files; parent: where clones go; named: the name the dialog itself gave, which the next
 * address may replace.
 * @typedef {{ source: string, workIn: string, repo: string, cloning: string | null, background: boolean, taken: boolean, parent: string, named: string }} SourceForm
 */

/** The Depth switch: only the last commits come (git clone --depth), how many at first. */
export const DEPTH_LABEL = 'Only recent commits';
export const DEFAULT_DEPTH = 50;
/** The most commits a depth asks for: more is the whole history anyway, and the host reads it as a 32-bit number. */
export const MAX_DEPTH = 1000000;

/**
 * The depth a typed number asks for: a whole number of commits, one at least; null for anything else.
 * @param {string} text
 */
export function depthOf(text) {
  const n = Number(text.trim());
  return text.trim() && Number.isInteger(n) && n >= 1 && n <= MAX_DEPTH ? n : null;
}

/** What a repository's address ends in, which its name doesn't. */
const GIT_END = /\.git$/i;
/** What parts an address or a path: "/", Windows' "\", and the ":" of git@host:owner/name. */
const PARTS = /[\\/:]+/;

/**
 * The name a repository's address gives its folder and workspace: "shop" of https://github.com/acme/shop.git.
 * @param {string} url
 */
export function repoName(url) {
  const last = url.trim().replace(/[\\/]+$/, '').split(PARTS).pop() ?? '';
  return last.replace(GIT_END, '');
}

/**
 * Where a clone goes until the user says otherwise: the repository's name in the folder clones go in.
 * @param {string} parent that folder (the last one cloned into, else the user's)
 * @param {string} url
 */
export function cloneInto(parent, url) {
  const name = repoName(url);
  if (!parent || !name) return '';
  const slash = parent.includes('\\') ? '\\' : '/';
  return `${parent.replace(/[\\/]+$/, '')}${slash}${name}`;
}

/**
 * The folder a path is in ("D:\Development" of "D:\Development\shop"), for the next clone.
 * @param {string} path
 */
export const parentOf = path => path.replace(/[\\/]+$/, '').replace(/[\\/]+[^\\/]*$/, '');

/** The first choice of "Worktrees start from" for a folder: whatever branch it has checked out at the time. */
export const CHECKED_OUT = '';

/**
 * The choices of "Worktrees start from", as [value, label]. A folder's: the branch checked out (followed, whichever
 * it is then), then its branches. A repository to clone: its default branch first, said to be that.
 * @param {{ source: string, current?: string | null, branches: string[] }} repo current: the branch checked out, or
 *   the default branch of a repository to clone
 * @returns {[string, string][]}
 */
export function startChoices({ source, current, branches }) {
  if (source === SOURCE.clone) {
    // Not answered yet: the clone checks out its default branch, and worktrees follow it.
    if (!current && !branches.length) return [[CHECKED_OUT, DEFAULT_BRANCH]];
    const rest = branches.filter(b => b !== current);
    return [...(current ? [/** @type {[string, string]} */ ([current, `${current} (the default branch)`])] : []), ...rest.map(b => /** @type {[string, string]} */ ([b, b]))];
  }
  return [[CHECKED_OUT, current ? `The branch checked out (${current})` : 'The branch checked out'], ...branches.map(b => /** @type {[string, string]} */ ([b, b]))];
}

/** What "Worktrees start from" offers for a repository to clone that hasn't answered yet. */
const DEFAULT_BRANCH = 'The default branch';

/** What is known of the folder the dialog names: still looked at, a repository, or none. */
export const REPO_STATE = Object.freeze({ looking: 'looking', repo: 'repo', none: 'none' });

/** Said when worktrees are picked for a folder that is no repository: the workspace keeps the choice. */
export const NOT_A_REPO_YET = 'Not a Git repository yet: agents work in the folder until it is.';

/**
 * Which rows under "Agents work in" show (it always does, and worktrees can be picked for any folder). The branch they
 * start from needs a repository: a folder that is one, or any clone. A folder that is none says what happens instead.
 * @param {{ source: string, worktree: boolean, repo: string }} at repo: REPO_STATE, of a folder
 * @returns {{ from: boolean, notARepo: boolean }}
 */
export function worktreeRows({ source, worktree, repo }) {
  if (!worktree) return { from: false, notARepo: false };
  if (source === SOURCE.clone) return { from: true, notARepo: false };
  return { from: repo === REPO_STATE.repo, notARepo: repo === REPO_STATE.none };
}
