// @ts-check
// What is said where, now that the window has a status bar of its own (windowbar.js): it says the workspace's
// repository and branch once, so a terminal's bar (statusbar.js) says git only where it differs. Rules only: no page.

import { AGENT_STATE } from './constants.js';

/** @typedef {import('./gitstatus.js').RepoState} RepoState */

/**
 * What a terminal's bar shows of git: nothing, its branch alone, that it left the workspace's folder (and for where),
 * or the whole part (to push and pull, the repository, the branch).
 */
export const GIT_PART = Object.freeze({ none: 'none', branch: 'branch', outside: 'outside', full: 'full' });

/**
 * What a terminal's bar shows of git.
 * @param {{ own: RepoState | null, workspace: RepoState | null, inside: boolean, ownWindow: boolean }} at own: the
 *   terminal's repository; workspace: the one the window's bar shows; inside: the terminal's folder is in the
 *   workspace's; ownWindow: the terminal is in a window of its own, which has no window bar
 */
export function gitPart({ own, workspace, inside, ownWindow }) {
  // No window bar speaks for these: a server's repository isn't the workspace's, a window of its own has no bar.
  if (ownWindow || own?.remote) return own ? GIT_PART.full : GIT_PART.none;
  // No repository on the window's bar: a terminal's own stays whole, as it was before there was a window bar.
  if (!workspace && own) return GIT_PART.full;
  if (own && own.root === workspace?.root) return GIT_PART.none;
  if (own?.worktree) return GIT_PART.branch;
  if (!inside) return GIT_PART.outside;
  return own ? GIT_PART.branch : GIT_PART.none;
}

/** A path with a drive letter or a backslash is Windows': its letters' case doesn't count. */
export const WINDOWS_PATH = /^[a-zA-Z]:|\\/;

/** @param {string} path with forward slashes and no slash at its end */
export const plain = path => path.replace(/\\/g, '/').replace(/\/+$/, '');

/**
 * Whether a folder is the workspace's or under it. A folder nobody knows counts as inside: nothing to warn about.
 * @param {string | null | undefined} folder
 * @param {string | null | undefined} base the workspace's folder
 */
export function isInside(folder, base) {
  if (!folder || !base) return true;
  const fold = WINDOWS_PATH.test(base) ? (/** @type {string} */ s) => s.toLowerCase() : (/** @type {string} */ s) => s;
  const [inner, outer] = [fold(plain(folder)), fold(plain(base))];
  return inner === outer || inner.startsWith(`${outer}/`);
}

/**
 * How many agents are working and how many wait for the user, over every terminal.
 * @param {Iterable<Tab>} tabs
 */
export function agentCounts(tabs) {
  const counts = { working: 0, needs: 0 };
  for (const tab of tabs) {
    if (tab.virtual) continue;
    if (tab.agent?.state === AGENT_STATE.working) counts.working++;
    else if (tab.agent?.state === AGENT_STATE.needsInput) counts.needs++;
  }
  return counts;
}
