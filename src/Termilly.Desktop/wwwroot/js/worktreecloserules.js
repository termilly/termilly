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

/**
 * What would be lost, in words: "3 changed files that are not committed, 1 file git ignores and 2 commits that are not
 * merged into main".
 * @param {Held} work
 */
export function holds(work) {
  const parts = [
    work.uncommitted ? `${count(work.uncommitted, 'changed file that is', 'changed files that are')} not committed` : '',
    work.ignored ? count(work.ignored, 'file git ignores', 'files git ignores') : '',
    work.commits ? `${count(work.commits, 'commit that is', 'commits that are')} not merged into ${work.base}` : '',
  ].filter(Boolean);
  return `It has ${parts.length > 2 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts.join(' and ')}`;
}
