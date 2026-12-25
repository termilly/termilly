// @ts-check
// What the sidebar says of a branch's pull request (research/mockups/sidebar-pr-status): how it stands as one status,
// that status in words, what its card lists and which button comes first. Pure, so the tests load it alone
// (tests/js/pullstatusrules.test.mjs).

import { GITHUB_CHECK_STATE, GITHUB_LINK_STATE, GITHUB_REVIEW_DECISION } from './constants.js';
import { ALL_TOGETHER, MERGE_LABEL, pullChecksText } from './pulltext.js';

/**
 * A pull request as the host sends it for the sidebar (GitHubBranchPulls.cs, GitHubSidebarPull).
 * @typedef {{ number: number, title: string, state: string, url: string, branch: string, base: string, headCommit: string,
 *   conflicts: boolean, mergeUnknown: boolean, checkCount: number, checkState: string | null, checks: { name: string, state: string }[],
 *   review: string | null, reviewers: string[] }} BranchPull
 */

/** How a pull request stands. */
export const PULL_STATUS = Object.freeze({
  failing: 'failing', conflicts: 'conflicts', changes: 'changes', ready: 'ready', running: 'running', checking: 'checking', review: 'review',
  draft: 'draft', merged: 'merged', closed: 'closed',
});
/** The most urgent first: a folded workspace shows its first, and the group lists them so. @type {readonly string[]} */
const URGENCY = Object.values(PULL_STATUS);

/** @param {{ state: string }} pull */
export const isOver = pull => pull.state === GITHUB_LINK_STATE.merged || pull.state === GITHUB_LINK_STATE.closed;

/** @param {BranchPull} pull @returns {string} one of PULL_STATUS */
export function statusOf(pull) {
  if (pull.state === GITHUB_LINK_STATE.merged) return PULL_STATUS.merged;
  if (pull.state === GITHUB_LINK_STATE.closed) return PULL_STATUS.closed;
  if (pull.checkState === GITHUB_CHECK_STATE.failing) return PULL_STATUS.failing;
  if (pull.conflicts) return PULL_STATUS.conflicts;
  if (pull.review === GITHUB_REVIEW_DECISION.changesRequested) return PULL_STATUS.changes;
  if (pull.state === GITHUB_LINK_STATE.draft) return PULL_STATUS.draft;
  if (pull.checkState === GITHUB_CHECK_STATE.running) return PULL_STATUS.running;
  if (pull.review === GITHUB_REVIEW_DECISION.waiting) return PULL_STATUS.review;
  return pull.mergeUnknown ? PULL_STATUS.checking : PULL_STATUS.ready;
}

/** Pull requests by urgency; those that stand alike keep their order. @template {BranchPull} P @param {P[]} pulls @returns {P[]} */
export const byUrgency = pulls => [...pulls].sort((a, b) => URGENCY.indexOf(statusOf(a)) - URGENCY.indexOf(statusOf(b)));

const REVIEW_WAITS = 'Waiting for review';
const CLOSED = 'Closed without a merge';
const CHECKING = 'Checking for conflicts';

/**
 * Its checks in words. GitHub counts a cancelled check as a failure, the list of them doesn't: what they come to together
 * is GitHub's to say.
 * @param {BranchPull} pull
 */
function checksText(pull) {
  const text = pullChecksText(pull);
  const listed = pull.checks.some(c => c.state === pull.checkState);
  return text && !listed ? ALL_TOGETHER[pull.checkState ?? ''] ?? text : text;
}

/** How it stands, in a few words. @param {BranchPull} pull */
export function statusLine(pull) {
  switch (statusOf(pull)) {
    case PULL_STATUS.failing: case PULL_STATUS.running: return checksText(pull) || (ALL_TOGETHER[pull.checkState ?? ''] ?? '');
    case PULL_STATUS.conflicts: return `Conflicts with ${pull.base}`;
    case PULL_STATUS.changes: return 'Changes requested';
    case PULL_STATUS.checking: return CHECKING;
    case PULL_STATUS.review: return REVIEW_WAITS;
    case PULL_STATUS.draft: return 'Draft';
    case PULL_STATUS.merged: return 'Merged';
    case PULL_STATUS.closed: return CLOSED;
    default: return pull.checkCount && pull.checks.every(c => c.state === GITHUB_CHECK_STATE.passing) ? checksText(pull) : 'Ready to merge';
  }
}

/** What a card's line is about, for its sign: a status, or something that's as it should be. */
export const CARD_SIGN = Object.freeze({ ...PULL_STATUS, good: 'good' });
/** A check's state as a card's sign; a skipped one asks for nothing. @type {Readonly<Record<string, string>>} */
const CHECK_SIGN = Object.freeze({
  [GITHUB_CHECK_STATE.failing]: CARD_SIGN.failing, [GITHUB_CHECK_STATE.running]: CARD_SIGN.running, [GITHUB_CHECK_STATE.passing]: CARD_SIGN.good,
});

/** @param {BranchPull} pull @returns {{ sign: string, text: string } | null} */
function reviewLine({ review, reviewers }) {
  const who = reviewers.join(', ');
  if (review === GITHUB_REVIEW_DECISION.changesRequested) return { sign: CARD_SIGN.changes, text: `${who || 'A reviewer'} requested changes` };
  if (review === GITHUB_REVIEW_DECISION.waiting) return { sign: CARD_SIGN.review, text: REVIEW_WAITS };
  return review === GITHUB_REVIEW_DECISION.approved ? { sign: CARD_SIGN.good, text: `Approved by ${who || 'a reviewer'}` } : null;
}

/**
 * What the card lists: how it ended, or its checks (with the ones that failed), its conflicts and its review.
 * @param {BranchPull} pull
 * @returns {{ sign: string, text: string, end?: string }[]}
 */
export function cardLines(pull) {
  if (pull.state === GITHUB_LINK_STATE.merged) return [{ sign: CARD_SIGN.merged, text: `Merged into ${pull.base}` }];
  if (pull.state === GITHUB_LINK_STATE.closed) return [{ sign: CARD_SIGN.closed, text: CLOSED }];
  const checks = checksText(pull);
  const failed = pull.checks.filter(c => c.state === GITHUB_CHECK_STATE.failing).map(c => c.name);
  const review = reviewLine(pull);
  return [
    ...(pull.state === GITHUB_LINK_STATE.draft ? [{ sign: CARD_SIGN.draft, text: 'Still a draft' }] : []),
    ...(checks ? [{ sign: CHECK_SIGN[pull.checkState ?? ''] ?? CARD_SIGN.review, text: checks, end: failed.join(', ') }] : []),
    ...(pull.conflicts ? [{ sign: CARD_SIGN.conflicts, text: `Conflicts with ${pull.base}` }] : []),
    ...(pull.mergeUnknown ? [{ sign: CARD_SIGN.checking, text: CHECKING }] : []),
    ...(review ? [review] : []),
  ];
}

/** What the card's first button does. */
export const PULL_ACT = Object.freeze({ merge: 'merge', ask: 'ask', cleanUp: 'clean-up' });

/**
 * The card's first button, by how the pull request stands; null when there is nothing to do but look.
 * @param {BranchPull} pull
 * @param {{ agent: string | null, worktree: boolean }} at the agent in its terminal, by name, and whether Termilly made
 *   that terminal's worktree
 * @returns {{ act: string, label: string } | null}
 */
export function firstAct(pull, { agent, worktree }) {
  const ask = (/** @type {string} */ label) => (agent ? { act: PULL_ACT.ask, label } : null);
  switch (statusOf(pull)) {
    case PULL_STATUS.ready: return { act: PULL_ACT.merge, label: MERGE_LABEL };
    case PULL_STATUS.failing: return ask(`Ask ${agent} to fix it`);
    case PULL_STATUS.conflicts: return ask(`Ask ${agent} to resolve them`);
    case PULL_STATUS.changes: return ask(`Send the review to ${agent}`);
    case PULL_STATUS.merged: return worktree ? { act: PULL_ACT.cleanUp, label: `Pull ${pull.base} and clean up` } : null;
    default: return null;
  }
}

/**
 * What the agent is asked. Only the number goes in: titles, branches, checks' names and reviews are other people's words, which
 * the agent reads on GitHub knowing they are.
 * @param {BranchPull} pull
 */
export function askPrompt(pull) {
  const it = `pull request #${pull.number}`;
  switch (statusOf(pull)) {
    case PULL_STATUS.failing: return `A check failed on this branch’s ${it}. Read why with gh, fix the cause and commit.`;
    case PULL_STATUS.conflicts: return `This branch’s ${it} has conflicts. Read its base with gh, merge the latest of that branch from origin into this one and resolve them.`;
    default: return `A reviewer requested changes on this branch’s ${it}. Read the review and its comments with gh, make the changes and commit.`;
  }
}
