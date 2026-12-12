// @ts-check
// Where a terminal's row says it works (research/mockups/worktrees, See A): a terminal in a worktree names its branch
// and what is new on it on the row's second line; an agent in the repository itself does too, once another works in
// a worktree beside it. Rules only: no page.

import { AGENT_STATE } from './constants.js';
import { branchStart } from './worksinrules.js';
import { isInside } from './statusplace.js';

/** What a row's second line says: what the agent does, or the branch it is on. */
export const LINE = Object.freeze({ activity: 'activity', branch: 'branch' });

/** What parts the line. */
const BETWEEN = ' · ';

/**
 * A branch as a narrow row names it: one Termilly named (agent/…) without that start.
 * @param {string} branch
 * @param {string} [start] what Termilly's branches start with (Settings can name them otherwise)
 */
export const shortBranch = (branch, start = branchStart(null)) => (start && branch.startsWith(start) && branch.length > start.length ? branch.slice(start.length) : branch);

/**
 * The row's line: the branch, the files changed and not committed, the commits not pushed.
 * @param {{ branch: string, changed?: number, ahead?: number, start?: string }} at start: what Termilly's branches start with
 */
export function branchLine({ branch, changed, ahead, start }) {
  return [shortBranch(branch, start), changed ? `${changed} changed` : '', ahead ? `↑${ahead}` : ''].filter(Boolean).join(BETWEEN);
}

/**
 * Whether a terminal's row names its branch: in a worktree always; in the repository itself only an agent, and only
 * while another terminal of the workspace is in a worktree of it (else every row would say the same).
 * @param {{ inWorktree: boolean, agent: boolean, branch: string | null | undefined, besideWorktree: boolean }} at
 */
export const namesBranch = at => !!at.branch && (at.inWorktree || (at.agent && at.besideWorktree));

/** The states in which what the agent does matters more than where. @type {(string | undefined)[]} */
const BUSY = [AGENT_STATE.working, AGENT_STATE.needsInput];

/**
 * Which of the two a row with a branch shows on its one line.
 * @param {{ state: string | undefined, activity: boolean }} at activity: the row has an activity line to show
 */
export const lineOf = at => (at.activity && BUSY.includes(at.state) ? LINE.activity : LINE.branch);

/**
 * Whether two paths name one folder, however their slashes (and on Windows their case) are written.
 * @param {string | null | undefined} a
 * @param {string | null | undefined} b
 */
export const sameFolder = (a, b) => !!a && !!b && isInside(a, b) && isInside(b, a);
