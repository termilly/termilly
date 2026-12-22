// @ts-check
// A GitHub issue as a To do task: Add to To do makes a task linked to the issue (its #number chip, the issue's text in its
// details), and so does Implement (js/implementwindow.js), which then starts an agent on it.

import { state, activeWs } from './store.js';
import { toastHere, TOAST } from './toasts.js';
import { addTasks, updateTask, findTask, findIssueTask, workspaceList, openTodo } from './todo.js';
import { issueDetails } from './githubtext.js';

/** @typedef {import('./github.js').Issue} Issue */
/** @typedef {import('./github.js').IssueContext} IssueContext */

/** How much of an issue's text goes into its task's details (the agent can read the rest on GitHub). */
const DETAILS_MOST = 4000;
/** @param {string} path */
const folderKey = path => path.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

/**
 * Whether a folder is the repository's, or inside it (not a sibling that only starts the same: app-other for app).
 * @param {string} folder
 * @param {string} root
 */
const inRepository = (folder, root) => folderKey(folder) === folderKey(root) || folderKey(folder).startsWith(`${folderKey(root)}/`);

/**
 * The To do list an issue's task goes in: the workspace whose folder is in the repository, else the one in front.
 * @param {string} root
 */
export const listFor = root => workspaceList(workspaceFor(root));

/**
 * The workspace a repository's issues belong to: the one whose folder is in the repository, else the one in front.
 * @param {string} root
 */
export function workspaceFor(root) {
  return state.workspaces.find(w => w.cwd && inRepository(w.cwd, root)) ?? activeWs() ?? state.workspaces[0];
}

/**
 * Says what was added to a list, and shows it there.
 * @param {string} text
 * @param {import('./todo.js').ListRef} ref
 */
export const saidInTodo = (text, ref) => toastHere({ text, state: TOAST.done, action: { label: 'Show', run: () => openTodo(ref) } });

/**
 * Add to To do: a task for the issue, linked to it, at the top of the repository's workspace's list; the task it
 * already is, when there's one.
 * @param {Issue} issue
 * @param {IssueContext} ctx
 * @param {{ quiet?: boolean }} [how] quiet: nothing is said, as it's started at once
 */
export function addIssueTask(issue, ctx, { quiet = false } = {}) {
  const linked = findIssueTask(ctx.repo, issue.number);
  if (linked) return linked;
  const ref = listFor(ctx.root);
  const [id] = addTasks(ref, [{ text: `#${issue.number} ${issue.title}`, details: issueDetails(issue, DETAILS_MOST) }]);
  updateTask(ref, id, { issue: { repo: ctx.repo, number: issue.number, url: issue.url } });
  const found = /** @type {NonNullable<ReturnType<typeof findTask>>} */ (findTask(id));
  if (!quiet) saidInTodo(`#${issue.number} is in To do`, ref);
  return found;
}
