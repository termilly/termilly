// @ts-check
// What the branch list worktrees start from shows (js/branchlist.js, research/mockups/worktree-branch-buttons): a Local
// and a Remote tab, the branch checked out first until something is typed, and what's typed finds in the open tab.

/** The list's two tabs. */
export const TAB = Object.freeze({ local: 'local', remote: 'remote' });
/** The most branches a tab shows: a repository can have thousands of remote ones. */
export const MAX_ROWS = 50;

/**
 * @typedef {{ name: string, remote?: boolean }} ListedBranch
 */

/**
 * The tab the list opens on: the one the pick is in.
 * @param {string} picked a branch's name, or '' for the branch checked out
 * @param {ListedBranch[]} branches
 */
export const tabOf = (picked, branches) => (branches.some(b => b.remote && b.name === picked) ? TAB.remote : TAB.local);

/**
 * The rows of a tab: whether the branch checked out leads, then its branches as git sorted them (newest first).
 * @template {ListedBranch} B
 * @param {{ branches: B[], tab: string, query: string }} shown
 * @returns {{ checkedOut: boolean, branches: B[] }}
 */
export function listRows({ branches, tab, query }) {
  const q = query.trim().toLowerCase();
  const remote = tab === TAB.remote;
  return {
    checkedOut: !q,
    branches: branches.filter(b => !!b.remote === remote && (!q || b.name.toLowerCase().includes(q))).slice(0, MAX_ROWS),
  };
}
