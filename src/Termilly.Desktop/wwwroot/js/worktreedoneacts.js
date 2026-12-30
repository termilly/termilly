// @ts-check
// What the done card of an agent's worktree does (worktreedone.js draws it): a merge into any local branch, as its
// kind says, and Undo; the branch brought up to its base; the changes on a Git page; what
// a merge leaves (Settings › Agents › After a merge).

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { state, persist, emit, EVENTS, tabTitle } from './store.js';
import { showToast } from './toasts.js';
import { GIT_TAB } from './gitwindowstate.js';
import { removeWorktreeShown } from './worktree.js';
import { finishTasks, reopenTasks } from './worktreetasks.js';
import { SETTING_VALUES } from './constants.js';

/** @typedef {import('./worktreedonerules.js').Work} Work */
/** @typedef {NonNullable<Tab['worktree']>} Worktree */
/**
 * What a merge was refused over: files changed in the repository's folder and not committed. canStash: they may be
 * stashed for it and put back after.
 * @typedef {{ files: string[], canStash: boolean }} InTheWay
 */
/**
 * Told why what a button asked for couldn't be done: the card says it, under its ways, and what to do about files in a
 * merge's way.
 * @typedef {(message: string, inTheWay?: InTheWay) => void} Failed
 */

const AFTER = SETTING_VALUES.afterMerge;

/** What each way a merge got there says, after "Merged into main.". @type {Record<string, string>} */
const PLACE_NOTE = { moved: 'The branch was moved ahead; no folder was touched.', aside: 'Done in a worktree made for it, removed after.' };

/** Where a failure goes when no card takes it: a note in that window. @param {Document} doc @returns {Failed} */
export const toastIn = doc => message => showToast({ text: message }, doc);

/** The steps of a merge the card shows while it runs, by their place in mergeSteps' list. */
export const MERGE_STEP = Object.freeze({ merge: 0, close: 1, remove: 2 });

/**
 * What a merge into `into` does, step by step: the merge, then what it leaves (`after`; Settings › Agents › After a
 * merge when not given).
 * @param {string} into
 * @param {string | null} [after]
 */
export function mergeSteps(into, after = state.settings.agents.afterMerge) {
  const merging = `Merging into ${into}`;
  if (after === AFTER.keep) return [merging];
  return [merging, 'Closing this terminal', after === AFTER.removeBranch ? 'Removing the worktree and its branch' : 'Removing the worktree'];
}

/**
 * Merges the branch into `into` as `kind` says; the card then says so, with Undo. What it leaves is `after`'s, or the
 * setting's when not given.
 * shown: told each step (MERGE_STEP) as it starts, for the card.
 * @param {Tab} tab
 * @param {Worktree} wt
 * @param {{ into: string, kind: string, after?: string | null, left?: number, stash?: boolean, commit?: boolean }} how left: how many files
 *   aren't committed; stash: the repository's uncommitted files in its way are stashed for it and put back after; commit: they are committed first
 * @param {Document} doc
 * @param {(step: number) => void} [shown]
 * @param {Failed} [failed]
 */
export async function merge(tab, wt, { into, kind, after = state.settings.agents.afterMerge, left, stash = false, commit = false }, doc, shown, failed = toastIn(doc)) {
  shown?.(MERGE_STEP.merge);
  const merged = await request(PAGE.worktreeMerge, { repo: wt.repo, path: wt.path, branch: wt.branch, into, kind, message: tabTitle(tab), stash, ...(commit ? { commit: `Changes before merging ${wt.branch}` } : {}) });
  if (!merged.ok) return void (merged.inTheWay?.length ? failed(merged.message, { files: merged.inTheWay, canStash: !!merged.canStash }) : failed(merged.message));
  // Before the terminal may close: a task in its own list goes with it.
  const tasks = finishTasks(wt, doc);
  wt.merged = { commit: merged.commit, base: merged.base, commits: merged.commits, before: merged.before, place: merged.place, head: merged.head, at: Date.now(), left, ...(tasks.length ? { tasks } : {}) };
  persist();
  emit(EVENTS.gitChanged);
  if (after !== AFTER.keep) {
    shown?.(MERGE_STEP.close);
    return void await removeMerged(wt, merged.base, after === AFTER.removeBranch, doc, () => shown?.(MERGE_STEP.remove));
  }
  const note = PLACE_NOTE[merged.place];
  if (note) showToast({ text: `Merged into ${merged.base}. ${note}` }, doc);
}

/**
 * The setting removes a merged worktree (and its branch): its terminals close once it's gone, and a note says what went.
 * @param {Worktree} wt
 * @param {string} base
 * @param {boolean} deleteBranch
 * @param {Document} doc
 * @param {() => void} onRemoving the terminals' shells ended, and the removal starts
 */
async function removeMerged(wt, base, deleteBranch, doc, onRemoving) {
  const gone = await removeWorktreeShown(wt, { deleteBranch, force: false, branchMerged: true }, onRemoving);
  showToast({ text: gone.ok ? `Merged into ${base}. The worktree is removed.` : `Merged into ${base}. The worktree couldn’t be removed: ${gone.message}` }, doc);
}

/**
 * Takes the card's merge out again.
 * @param {Worktree} wt
 * @param {Document} doc
 * @param {Failed} [failed]
 */
export async function undoMerge(wt, doc, failed = toastIn(doc)) {
  const undone = await request(PAGE.worktreeUndoMerge, { repo: wt.repo, commit: wt.merged?.commit, into: wt.merged?.base, before: wt.merged?.before ?? null });
  if (!undone.ok) return void failed(undone.message);
  const tasks = wt.merged?.tasks ?? [];
  reopenTasks(tasks);
  // The next merge finishes them again.
  if (tasks.length) wt.tasks = [...new Set([...(wt.tasks ?? []), ...tasks])];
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
 * @param {Failed} [failed]
 */
export async function updateBranch(wt, base, doc, failed = toastIn(doc)) {
  const done = await request(PAGE.worktreeUpdate, { path: wt.path, into: base });
  if (!done.ok) {
    failed(done.message);
    return true;
  }
  if (done.updated) emit(EVENTS.gitChanged);
  return done.updated;
}

/**
 * Resolve in Git: the base merged into the branch in its worktree, its conflicts left there and the first one shown on
 * a Git page as big as the workspace. When the base no longer conflicts the merge just goes through.
 * @param {Worktree} wt
 * @param {string} base
 * @param {Tab} chat
 * @param {Document} doc
 * @param {Failed} [failed]
 */
export async function resolveInGit(wt, base, chat, doc, failed = toastIn(doc)) {
  const done = await request(PAGE.worktreeUpdate, { path: wt.path, into: base, keepConflicts: true });
  if (!done.ok) return void failed(done.message);
  emit(EVENTS.gitChanged);
  if (!done.updated) openOnPage(chat, { folder: wt.path, show: GIT_TAB.changes, conflict: true });
}

/**
 * Git on a page of the workspace of the chat the card is in; from a chat in a window of its own, in the Git window, as
 * the page would open in another window than the one the user is in.
 * @param {Tab} chat
 * @param {{ folder: string, show: string, commit?: import('./gitwindowstate.js').ShownChange, conflict?: boolean }} what conflict: at the first one, on a page as big as the workspace
 */
const openOnPage = (chat, what) => emit(EVENTS.openGit, { ...what, ...(chat.detached ? { own: true } : { pageOf: chat }) });

/**
 * The changes in Git, on the worktree: everything on the branch, or what isn't committed when that is all.
 * @param {Worktree} wt
 * @param {Work | null} work
 * @param {string | undefined} path the file to show first
 * @param {Tab} chat
 */
export function seeChanges(wt, work, path, chat) {
  if (work?.commits) openOnPage(chat, { folder: wt.path, show: GIT_TAB.history, commit: { hash: work.head, since: work.from, title: `On ${wt.branch}`, ...(path ? { path } : {}) } });
  else openOnPage(chat, { folder: wt.path, show: GIT_TAB.changes });
}

/**
 * The repository's folder in Git, to commit what is in a merge's way.
 * @param {Worktree} wt
 * @param {Tab} chat
 */
export const openRepository = (wt, chat) => openOnPage(chat, { folder: wt.repo, show: GIT_TAB.changes });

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
