// @ts-check
// What becomes of an agent's worktree when its terminal closes, as rules (js/worktreeclose.js acts on them). No DOM.

/** Kept as it is, removed unasked (nothing in it), or asked about (it holds work). */
export const ON_CLOSE = Object.freeze({ keep: 'keep', remove: 'remove', ask: 'ask' });

/** The question's words. */
export const QUESTION = Object.freeze({
  title: 'Keep this terminal’s worktree?', lost: 'Removing it deletes them.', keep: 'Keep the worktree', remove: 'Remove it',
});

/**
 * What a worktree holds, of what the host says (WorktreeWork.cs): commits its base hasn’t, files not committed, ignored
 * files that are someone’s (a .env; git status leaves them out).
 * @typedef {{ commits: number, uncommitted: number, ignored?: number, base: string, exists: boolean }} Held
 */

/**
 * @param {{ work: Held | null, workspaceOpen: boolean, inUse: boolean }} at work: null when the host couldn't say;
 *   workspaceOpen: false when the terminal went with its workspace; inUse: another terminal works in it
 */
export function onClose({ work, workspaceOpen, inUse }) {
  if (!work?.exists || inUse) return ON_CLOSE.keep;
  if (work.commits === 0 && work.uncommitted === 0 && !work.ignored) return ON_CLOSE.remove;
  return workspaceOpen ? ON_CLOSE.ask : ON_CLOSE.keep;
}

/** @param {number} n @param {string} one @param {string} many */
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** The files only the worktree has, in words. @param {Held} work */
const looseFiles = work => [
  work.uncommitted ? `${count(work.uncommitted, 'changed file that is', 'changed files that are')} not committed` : '',
  work.ignored ? count(work.ignored, 'file git ignores', 'files git ignores') : '',
].filter(Boolean);

/** The commits only the branch has, in words. @param {Held} work */
const looseCommits = work => (work.commits ? [`${count(work.commits, 'commit that is', 'commits that are')} not merged into ${work.base}`] : []);

/** @param {string[]} parts */
const listed = parts => (parts.length > 2 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts.join(' and '));

/**
 * What would be lost, in words: "3 changed files that are not committed, 1 file git ignores and 2 commits that are not
 * merged into main".
 * @param {Held} work
 */
export const holds = work => `It has ${listed([...looseFiles(work), ...looseCommits(work)])}`;

// ---- Closed by hand ----

/** The words of the question a terminal closed by hand asks first. */
export const CLOSING = Object.freeze({
  body: 'Tick what to clean up, or leave everything for later.', folder: 'Remove the worktree', branch: 'Delete the branch',
  leave: 'Close and leave it', clean: 'Close and clean up',
});

/** @param {Held} work */
const isEmpty = work => !work.commits && !work.uncommitted && !work.ignored;

/**
 * Whether closing by hand asks what to clean up. Not for a worktree no prompt was sent in that is still empty (it goes
 * unasked, as nothing was worked on), nor when its folder is gone or git can't say.
 * @param {{ work: Held | null, unnamed: boolean }} at
 */
export const asksFirst = ({ work, unnamed }) => !!work?.exists && !(unnamed && isEmpty(work));

/**
 * What can be cleaned up: what goes with each, and whether it's ticked at first (only when nothing at all would be lost).
 * @param {Held} work
 */
export function parts(work) {
  const files = looseFiles(work), commits = looseCommits(work), ticked = isEmpty(work);
  return {
    folder: { says: files.length ? `Deletes ${listed(files)}.` : 'Nothing in it is uncommitted.', ticked },
    branch: { says: commits.length ? `Deletes ${listed(commits)}.` : `It has no commits that ${work.base} doesn’t have.`, ticked },
  };
}

/** Whether a worktree holds work it didn't when the question was asked. @param {Held} now @param {Held} then */
export const holdsMore = (now, then) => now.commits > then.commits || now.uncommitted > then.uncommitted || (now.ignored ?? 0) > (then.ignored ?? 0);

/**
 * How the host removes what was ticked: by force only when the question named something that goes with it.
 * @param {Held} work
 * @param {boolean} branch the branch too
 */
export const removalOf = (work, branch) => ({
  deleteBranch: branch, force: looseFiles(work).length > 0 || (branch && work.commits > 0),
  // Nothing only it has: it goes also when git doesn't count it as merged into what is checked out.
  branchMerged: branch && work.commits === 0,
});
