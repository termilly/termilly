// @ts-check
// What becomes of the changes once Implement's work is through, where its plan says so: they're committed, and pushed with a
// pull request. Only in the worktree made for the work, on its branch: a checkout can have the user's own changes in it.

import { PAGE } from './protocol.js';
import { askGitHub, gitHubOf } from './github.js';
import { FINISH } from './todoplan.js';

/** @typedef {import('./todoplan.js').ImplementPlan} ImplementPlan */

/** An issue's task starts with its number, which the commit's subject doesn't need. */
const ISSUE_NUMBER = /^#\d+\s+/;

/** Whether git has something uncommitted. @param {{ staged?: any[], unstaged?: any[], untracked?: any[], conflicted?: any[] }} tree */
const hasChanges = tree => [tree.staged, tree.unstaged, tree.untracked, tree.conflicted].some(files => !!files?.length);

/** @param {string} folder */
const statusOf = folder => askGitHub(PAGE.gitviewStatus, { folder });

/** The commit's subject and the pull request's title. @param {TodoTask} task */
export const titleOf = task => task.text.replace(ISSUE_NUMBER, '').trim();

/**
 * A pull request's text: what the agent says it did, and the issue it closes.
 * @param {TodoTask} task
 * @param {string} summary
 */
export const requestBody = (task, summary) => [summary.trim(), task.issue ? `Closes #${task.issue.number}` : ''].filter(Boolean).join('\n\n');

/**
 * Pushes the branch the work is on and makes its pull request.
 * @param {TodoTask} task
 * @param {ImplementPlan} plan
 * @param {string} root
 * @param {string} branch
 * @param {string} summary
 */
async function request(task, plan, root, branch, summary) {
  const base = plan.base || (await gitHubOf(root)).defaultBranch || '';
  await askGitHub(PAGE.gitviewPush, { root });
  const made = await askGitHub(PAGE.githubPrCreate, { root, base, head: branch, title: titleOf(task), body: requestBody(task, summary), draft: false });
  return `Pull request #${made.number}: ${made.url}`;
}

/**
 * Commits the work, and makes its pull request where the plan says so.
 * @param {TodoTask} task
 * @param {ImplementPlan} plan
 * @param {string} folder where the work was done
 * @param {string} summary what the agent says it did
 * @returns {Promise<string>} what was done, or why it wasn't, for Review
 */
export async function finishWork(task, plan, folder, summary) {
  if (!plan.ownBranch) return 'Not committed: it had no worktree of its own.';
  let done = '';
  try {
    const tree = await statusOf(folder);
    if (tree.branch !== plan.ownBranch) return `Not committed: the worktree is on ${tree.branch || 'no branch'} now, not on ${plan.ownBranch}.`;
    if (hasChanges(tree)) {
      const { hash } = await askGitHub(PAGE.gitviewCommitCreate, { root: tree.root, message: titleOf(task), all: true });
      done = `Committed ${String(hash).slice(0, SHORT_HASH)}.`;
    }
    if (plan.finish !== FINISH.pr) return done || 'Nothing was left to commit.';
    return [done, await request(task, plan, tree.root, tree.branch, summary)].filter(Boolean).join(' ');
  } catch (e) {
    return [done, `${done ? 'No pull request' : 'Not committed'}: ${/** @type {Error} */ (e).message}`].filter(Boolean).join(' ');
  }
}

/** How much of a commit's hash is shown. */
const SHORT_HASH = 7;
