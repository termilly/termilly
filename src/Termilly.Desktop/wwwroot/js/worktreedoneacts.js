// @ts-check
// What the done card of an agent's worktree does (worktreedone.js draws it): a merge into any local branch, as its
// kind says, and Undo; a pull request or a push with the Git window's own dialogs; the changes in the Git window; what
// a merge leaves (Settings › Agents › After a merge).

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { state, persist, emit, EVENTS, tabTitle } from './store.js';
import { showToast } from './toasts.js';
import { askOn, GIT_TAB } from './gitwindowstate.js';
import { gitHubOf, whyNoGitHub } from './github.js';
import { openPush, openPullRequest, canPush } from './gitwrite.js';
import { removeWorktree } from './worktree.js';
import { SETTING_VALUES } from './constants.js';

/** @typedef {import('./worktreedonerules.js').Work} Work */
/** @typedef {NonNullable<Tab['worktree']>} Worktree */

const AFTER = SETTING_VALUES.afterMerge;

/** What each way a merge got there says, after "Merged into main.". @type {Record<string, string>} */
const PLACE_NOTE = { moved: 'The branch was moved ahead; no folder was touched.', aside: 'Done in a worktree made for it, removed after.' };

/**
 * The Git window's context for the worktree: its status, and how it asks the host.
 * @param {Worktree} wt
 * @param {Document} doc
 * @param {import('./github.js').GitHubStatus} github
 */
async function writeContext(wt, doc, github) {
  /** @type {import('./gitsafety.js').Ask} */
  const ask = (type, payload) => askOn(null, type, payload);
  const repo = await ask(PAGE.gitviewStatus, { folder: wt.path });
  /** @type {import('./gitwrite.js').WriteContext} */
  const ctx = { repo, ask, refresh: async () => {}, showGitError: async text => { showToast({ text }, doc); }, github };
  return ctx;
}

/**
 * A pull request for the branch, with the Git window's own dialogs: Push first when there is something to push (it
 * asks, and Create pull request follows), else Create pull request.
 * @param {Worktree} wt
 * @param {Document} doc
 */
export async function pullRequest(wt, doc) {
  const github = await gitHubOf(wt.repo);
  if (!github.available) return void showToast({ text: whyNoGitHub(github) }, doc);
  const ctx = await writeContext(wt, doc, github);
  await (canPush(ctx.repo) ? openPush(ctx) : openPullRequest(ctx));
}

/**
 * Pushes the branch only, with the Git window's Push dialog.
 * @param {Worktree} wt
 * @param {Document} doc
 */
export async function pushOnly(wt, doc) {
  const github = await gitHubOf(wt.repo);
  await openPush(await writeContext(wt, doc, github));
}

/**
 * Merges the branch into `into` as `kind` says; the card then says so, with Undo. What a merge leaves is the setting's.
 * @param {Tab} tab
 * @param {Worktree} wt
 * @param {{ into: string, kind: string }} how
 * @param {Document} doc
 */
export async function merge(tab, wt, { into, kind }, doc) {
  const merged = await request(PAGE.worktreeMerge, { repo: wt.repo, path: wt.path, branch: wt.branch, into, kind, message: tabTitle(tab) });
  if (!merged.ok) return void showToast({ text: merged.message }, doc);
  wt.merged = { commit: merged.commit, base: merged.base, commits: merged.commits, before: merged.before, place: merged.place, head: merged.head };
  persist();
  emit(EVENTS.gitChanged);
  const after = state.settings.agents.afterMerge;
  if (after !== AFTER.keep) return void await removeMerged(wt, merged.base, after === AFTER.removeBranch, doc);
  const note = PLACE_NOTE[merged.place];
  if (note) showToast({ text: `Merged into ${merged.base}. ${note}` }, doc);
}

/**
 * The setting removes a merged worktree (and its branch): its terminals close, and a note says what went.
 * @param {Worktree} wt
 * @param {string} base
 * @param {boolean} deleteBranch
 * @param {Document} doc
 */
async function removeMerged(wt, base, deleteBranch, doc) {
  const gone = await removeWorktree(wt, { deleteBranch, force: false, branchMerged: true });
  showToast({ text: gone.ok ? `Merged into ${base}. The worktree is removed.` : `Merged into ${base}. The worktree couldn’t be removed: ${gone.message}` }, doc);
}

/**
 * Takes the card's merge out again.
 * @param {Worktree} wt
 * @param {Document} doc
 */
export async function undoMerge(wt, doc) {
  const undone = await request(PAGE.worktreeUndoMerge, { repo: wt.repo, commit: wt.merged?.commit, into: wt.merged?.base, before: wt.merged?.before ?? null });
  if (!undone.ok) return void showToast({ text: undone.message }, doc);
  wt.merged = null;
  persist();
  emit(EVENTS.gitChanged);
}

/**
 * Update the branch: the base's new commits merged into it in its worktree. False when they would conflict, and the
 * branch is as it was: the agent is asked then.
 * @param {Worktree} wt
 * @param {string} base
 * @param {Document} doc
 */
export async function updateBranch(wt, base, doc) {
  const done = await request(PAGE.worktreeUpdate, { path: wt.path, into: base });
  if (!done.ok) {
    showToast({ text: done.message }, doc);
    return true;
  }
  if (done.updated) emit(EVENTS.gitChanged);
  return done.updated;
}

/**
 * The changes in the Git window, on the worktree: everything on the branch, or what isn't committed when that is all.
 * @param {Worktree} wt
 * @param {Work | null} work
 */
export function seeChanges(wt, work) {
  if (work?.commits) emit(EVENTS.openGit, { folder: wt.path, show: GIT_TAB.history, commit: { hash: work.head, since: work.from, title: `On ${wt.branch}` } });
  else emit(EVENTS.openGit, { folder: wt.path, show: GIT_TAB.changes });
}

/**
 * The repository's local branches a merge can go into: the one its folder is on first, then as git lists them; not the
 * agent's own.
 * @param {Worktree} wt
 * @returns {Promise<string[]>}
 */
export async function mergeTargets(wt) {
  const m = await request(PAGE.gitviewBranches, { root: wt.repo });
  if (m.error || !Array.isArray(m.data)) return [];
  /** @type {import('./gitsearch.js').Branch[]} */
  const local = m.data.filter((/** @type {import('./gitsearch.js').Branch} */ b) => !b.remote && b.name !== wt.branch);
  return [...new Set([...local.filter(b => b.current).map(b => b.name), ...local.map(b => b.name)])];
}
