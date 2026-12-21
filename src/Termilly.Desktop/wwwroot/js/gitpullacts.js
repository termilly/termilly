// @ts-check
// What the Git window does with a pull request (js/gitpullview.js): merges it on GitHub, checks it out in a worktree to
// try, and fetches its commits so its changes can be shown.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { escapeHtml } from './ui.js';
import { modal, FORM_DIALOG } from './dialogs.js';
import { find, field, showError } from './dom.js';
import { dropdown } from './popups.js';
import { newTab } from './panes.js';
import { markWorktree } from './worktree.js';
import { toastHere, TOAST } from './toasts.js';
import { askGitHub } from './github.js';
import { askOn } from './gitwindowstate.js';
import { workspaceFor } from './issueimplement.js';
import { GITHUB_MERGE_WAY, GITHUB_LINK_STATE } from './constants.js';
import { MOST_TRIES, NAME_TAKEN, numbered } from './worksinrules.js';
import { pullChecksText, checkedOutAt, tryBranch } from './pulltext.js';

/** @typedef {import('./github.js').IssueContext} IssueContext */
/**
 * A pull request in full, as the host sends it (GitHubPulls.cs, GitHubPull).
 * @typedef {{ number: number, title: string, state: string, author: string, createdAt: string, url: string, body: string,
 *   branch: string, head: string, base: string, headCommit: string, baseCommit: string, fork: boolean, conflicts: boolean,
 *   files: number, commitCount: number, checkCount: number, checkState: string | null,
 *   closes: import('./gitpulls.js').ClosedIssue[], mergeWays: string[],
 *   posts: { author: string, body: string, createdAt: string, review: string | null }[],
 *   commits: { hash: string, subject: string, author: string, date: string }[],
 *   checks: { name: string, state: string, url: string | null, seconds: number | null }[] }} Pull
 */

/** @type {Readonly<Record<string, string>>} */
const WAY_LABEL = Object.freeze({
  [GITHUB_MERGE_WAY.merge]: 'Merge commit', [GITHUB_MERGE_WAY.squash]: 'Squash into one commit', [GITHUB_MERGE_WAY.rebase]: 'Rebase',
});

/**
 * Why a pull request can't be merged now, or null when it can (GitHub may still refuse, and says why).
 * @param {Pull} pull
 */
export function cantMerge(pull) {
  if (pull.state === GITHUB_LINK_STATE.draft) return 'It’s still a draft';
  if (pull.conflicts) return `It conflicts with ${pull.base}`;
  return null;
}

/**
 * Merges it on GitHub, after asking how. True when it merged.
 * @param {Pull} pull
 * @param {IssueContext} ctx
 */
export function openMerge(pull, ctx) {
  const checks = pullChecksText(pull);
  return modal(FORM_DIALOG, `<h3>Merge #${pull.number} into ${escapeHtml(pull.base)}</h3>
    <p class="dialog-sub">${escapeHtml(pull.title)}</p>
    <label class="dialog-field">How<select class="field" name="way" aria-label="How">${pull.mergeWays.map(w => `<option value="${escapeHtml(w)}">${WAY_LABEL[w] ?? escapeHtml(w)}</option>`).join('')}</select></label>
    ${checks ? `<p class="dialog-sub">${checks}.</p>` : ''}
    <p class="dialog-error" data-error hidden></p>
    <div class="dialog-actions"><button class="btn" data-cancel data-no-enter>Cancel</button><button class="btn primary" data-ok>Merge</button></div>`,
  (dialog, close) => {
    const ok = /** @type {HTMLButtonElement} */ (find(dialog, '[data-ok]'));
    dropdown(/** @type {HTMLSelectElement} */ (find(dialog, '[name=way]')));
    const submit = async () => {
      if (ok.disabled) return;
      ok.disabled = true;
      try {
        await askGitHub(PAGE.githubPullMerge, { root: ctx.root, number: pull.number, way: field(dialog, '[name=way]').value, head: pull.headCommit });
        toastHere({ text: `Merged #${pull.number} into ${pull.base}`, state: TOAST.done });
        close(true);
      } catch (e) {
        showError(find(dialog, '[data-error]'), /** @type {Error} */ (e).message);
        ok.disabled = false;
      }
    };
    return { submit };
  });
}

/**
 * Has the pull request's commits here, and says where its changes start.
 * @param {Pull} pull
 * @param {IssueContext} ctx
 * @returns {Promise<{ head: string, since: string }>}
 */
export const fetchPull = (pull, ctx) => askGitHub(PAGE.githubPullFetch, { root: ctx.root, head: pull.headCommit, base: pull.baseCommit });

/**
 * A worktree at the pull request's newest commit, on a branch of its own. The repository's set-up command isn't run in
 * it: a contributor's change could make that command run anything.
 * @param {Pull} pull
 * @param {IssueContext} ctx
 */
async function makeWorktree(pull, ctx) {
  await fetchPull(pull, ctx);
  const make = (/** @type {string} */ branch) => request(PAGE.worktreeCreate, { folder: ctx.root, branch, base: pull.headCommit });
  let made = await make(tryBranch(pull.number));
  for (let n = 2; !made.ok && NAME_TAKEN.test(made.message) && n <= MOST_TRIES; n++) made = await make(numbered(tryBranch(pull.number), n));
  if (!made.ok) throw new Error(made.message);
  return made;
}

/**
 * Check out: a terminal in a worktree with the pull request, the one that has it already or a new one.
 * @param {Pull} pull
 * @param {IssueContext} ctx
 */
export async function checkOut(pull, ctx) {
  try {
    /** @type {import('./gitcleanup.js').Worktree[]} */
    const worktrees = await askOn(null, PAGE.gitviewWorktrees, { root: ctx.root });
    const there = checkedOutAt(worktrees, pull);
    const made = there ? null : await makeWorktree(pull, ctx);
    const path = there?.path ?? made?.path ?? ctx.root;
    const tab = newTab({ wsId: workspaceFor(ctx.root)?.id, cwd: path });
    if (made) markWorktree(tab, made);
    toastHere({ text: `#${pull.number} is checked out in ${path}`, state: TOAST.done });
  } catch (e) {
    toastHere({ text: /** @type {Error} */ (e).message, state: TOAST.failed });
  }
}
