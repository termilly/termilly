// @ts-check
// What a terminal's row and title bar say of the worktree it works in (research/mockups/worktrees, See A): its branch, in
// short, and what is new on it. Rules only: no page.

import { branchStart } from './worksinrules.js';
import { isInside } from './statusplace.js';

/** What parts a line. */
const BETWEEN = ' · ';

/**
 * A branch as a narrow bar names it: one Termilly named (agent/…) without that start.
 * @param {string} branch
 * @param {string} [start] what Termilly's branches start with (Settings can name them otherwise)
 */
export const shortBranch = (branch, start = branchStart(null)) => (start && branch.startsWith(start) && branch.length > start.length ? branch.slice(start.length) : branch);

/**
 * What is new on a branch: the files changed and not committed, the commits not pushed; empty when nothing is.
 * @param {{ changed?: number, ahead?: number }} at
 */
export const newsLine = ({ changed, ahead }) => [changed ? `${changed} changed` : '', ahead ? `↑${ahead}` : ''].filter(Boolean).join(BETWEEN);

/**
 * Whether two paths name one folder, however their slashes (and on Windows their case) are written.
 * @param {string | null | undefined} a
 * @param {string | null | undefined} b
 */
export const sameFolder = (a, b) => !!a && !!b && isInside(a, b) && isInside(b, a);
