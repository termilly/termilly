// @ts-check
// The words the Git window's pull requests make up on their own: how a commit's checks went all told,
// and where a pull request is checked out. Pure, so the tests load it alone (tests/js/pulltext.test.mjs).

import { GITHUB_CHECK_STATE } from './constants.js';

/** How all of a pull request's checks stand, in words. @type {Readonly<Record<string, string>>} */
export const ALL_TOGETHER = Object.freeze({
  [GITHUB_CHECK_STATE.passing]: 'Its checks passed', [GITHUB_CHECK_STATE.failing]: 'A check failed',
  [GITHUB_CHECK_STATE.running]: 'Its checks are running', [GITHUB_CHECK_STATE.other]: 'Its checks were skipped',
});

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

/**
 * A pull request's checks, before it's merged: with more than GitHub's answer lists, only how they stand together; and
 * skipped ones never count as passed.
 * @param {{ checks: { state: string }[], checkCount: number, checkState: string | null }} pull
 */
export function pullChecksText({ checks, checkCount, checkState }) {
  if (!checkCount) return '';
  if (checkCount > checks.length) return ALL_TOGETHER[checkState ?? ''] ?? '';
  const states = checks.map(c => c.state);
  const passed = states.filter(s => s === GITHUB_CHECK_STATE.passing).length;
  const undecided = [GITHUB_CHECK_STATE.failing, GITHUB_CHECK_STATE.running].some(s => states.includes(s));
  return undecided || passed === checkCount ? checksSummary(states) : `${passed} of ${checkCount} check${checkCount === 1 ? '' : 's'} passed`;
}

/** An issue a pull request closes, as the page names it: with its repository when that's another one. @param {{ number: number, repo: string }} issue @param {string} repo */
export const issueName = (issue, repo) => `${issue.repo.toLowerCase() === repo.toLowerCase() ? '' : issue.repo}#${issue.number}`;

/** The button that merges one. */
export const MERGE_LABEL = 'Merge';

/** The branch a pull request is checked out on to try it. @param {number} number */
export const tryBranch = number => `pr-${number}`;

/**
 * Where a pull request is checked out already, at its newest commit: on the branch made for it, or on its own branch when
 * that's this repository's. A worktree behind it (or with work of its own) isn't the pull request.
 * @template {{ path: string, branch: string | null, head: string, prunable: boolean }} W
 * @param {W[]} worktrees
 * @param {{ number: number, branch: string, fork: boolean, headCommit: string }} pull
 * @returns {W | null}
 */
export const checkedOutAt = (worktrees, pull) => worktrees.find(w => !w.prunable && w.head === pull.headCommit
  && ((!pull.fork && w.branch === pull.branch) || !!w.branch?.startsWith(tryBranch(pull.number)))) ?? null;
