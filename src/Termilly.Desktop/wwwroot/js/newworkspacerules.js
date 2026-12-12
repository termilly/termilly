// @ts-check
// New workspace's repository choices, as rules (js/newworkspacesource.js draws and acts on them): where its folder
// comes from, the name a repository's address gives, where a clone goes, and the branches worktrees can start from.
// No DOM.

/** Where a new workspace's folder comes from: one on this computer, or a repository cloned for it. */
export const SOURCE = Object.freeze({ folder: 'folder', clone: 'clone' });
export const SOURCE_LABEL = Object.freeze({ [SOURCE.folder]: 'A folder on this computer', [SOURCE.clone]: 'Clone from Git' });

/** The create button's words, by source, and while a clone runs. */
export const CREATE_LABEL = Object.freeze({ [SOURCE.folder]: 'Create workspace', [SOURCE.clone]: 'Clone and create' });
export const CLONING = 'Cloning…';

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
    const rest = branches.filter(b => b !== current);
    return [...(current ? [/** @type {[string, string]} */ ([current, `${current} (the default branch)`])] : []), ...rest.map(b => /** @type {[string, string]} */ ([b, b]))];
  }
  return [[CHECKED_OUT, current ? `The branch checked out (${current})` : 'The branch checked out'], ...branches.map(b => /** @type {[string, string]} */ ([b, b]))];
}
