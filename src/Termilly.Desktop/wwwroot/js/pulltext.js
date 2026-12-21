// @ts-check
// The words the Git window's pull requests make up on their own: how a commit's checks went all told,
// and where a pull request is checked out. Pure, so the tests load it alone (tests/js/pulltext.test.mjs).

import { GITHUB_CHECK_STATE } from './constants.js';

/**
 * Checks told as one: failing if any failed, else running if any runs, else passing if any passed.
 * @param {string[]} states one of GITHUB_CHECK_STATE each
 */
export const overallCheck = states =>
  [GITHUB_CHECK_STATE.failing, GITHUB_CHECK_STATE.running, GITHUB_CHECK_STATE.passing].find(s => states.includes(s)) ?? GITHUB_CHECK_STATE.other;

/** @param {string[]} states one of GITHUB_CHECK_STATE each */
export function checksSummary(states) {
  const count = (/** @type {string} */ state) => states.filter(s => s === state).length;
  const failed = count(GITHUB_CHECK_STATE.failing);
  const running = count(GITHUB_CHECK_STATE.running);
  if (failed) return `${failed} of ${states.length} check${states.length === 1 ? '' : 's'} failed`;
  if (running) return `${running} check${running === 1 ? '' : 's'} running`;
  return `All ${states.length} check${states.length === 1 ? '' : 's'} passed`;
}

/** The branch a pull request is checked out on to try it. @param {number} number */
export const tryBranch = number => `pr-${number}`;

/**
 * Where a pull request is checked out already: at its newest commit on the branch made for it, or on its own branch when
 * that's this repository's (the user's own work).
 * @template {{ path: string, branch: string | null, head: string, prunable: boolean }} W
 * @param {W[]} worktrees
 * @param {{ number: number, branch: string, fork: boolean, headCommit: string }} pull
 * @returns {W | null}
 */
export const checkedOutAt = (worktrees, pull) => worktrees.find(w => !w.prunable
  && ((!pull.fork && w.branch === pull.branch) || (!!w.branch?.startsWith(tryBranch(pull.number)) && w.head === pull.headCommit))) ?? null;
