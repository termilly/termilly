// @ts-check
// Add to To do for rows of the Git window's Issues tab: a task takes its issue's text, which the list doesn't carry, so each
// issue is read first.

import { PAGE } from './protocol.js';
import { askGitHub } from './github.js';
import { addIssueTask, listFor, saidInTodo } from './issueimplement.js';
import { toastHere, TOAST } from './toasts.js';

/**
 * @param {import('./github.js').IssueRow[]} rows
 * @param {import('./github.js').IssueContext} ctx
 */
export async function addRowsToTodo(rows, ctx) {
  const many = rows.length > 1;
  try {
    /** @type {import('./github.js').Issue[]} */
    const issues = await Promise.all(rows.map(row => askGitHub(PAGE.githubIssue, { root: ctx.root, number: row.number })));
    // Each goes on top of the list: the last first, so they stay in their order.
    for (const issue of issues.reverse()) addIssueTask(issue, ctx, { quiet: many });
    if (many) saidInTodo(`${rows.length} issues are in To do`, listFor(ctx.root));
  } catch (e) {
    toastHere({ text: /** @type {Error} */ (e).message, state: TOAST.failed });
  }
}
