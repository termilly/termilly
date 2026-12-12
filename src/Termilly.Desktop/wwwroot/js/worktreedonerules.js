// @ts-check
// The done card of an agent in a worktree (research/mockups/worktrees, Done A): under the agent's last answer, what
// its branch holds and where the work goes. Which state the card is in, its words and its buttons. Rules only: no page.

/**
 * What a worktree's branch holds (WorktreeWork.cs): against `base`, the branch the repository's folder is on.
 * conflicts: the files a merge would conflict in; null when git can't say. from, head: the commits the branch parted
 * at and stands at.
 * @typedef {{ branch: string, base: string, from: string, head: string, commits: number, files: { path: string, added: number, removed: number }[],
 *   uncommitted: number, conflicts: string[] | null, exists: boolean }} Work
 */
/** A merge done from the card: the merge's commit (what Undo takes out), where it went, how many commits it brought. @typedef {{ commit: string, base: string, commits: number }} Merged */
/** The branch's pull request, as GitHub says. @typedef {{ number: number, url: string, state: string }} PullRequest */

/**
 * The card's states. none: no card (the branch holds nothing yet). working: the agent is at it. ready: all
 * committed, merges cleanly. uncommitted: files changed and not committed. conflicts: a merge would conflict.
 * pr: the branch has a pull request. merged: merged from the card.
 */
export const DONE = Object.freeze({ none: 'none', working: 'working', ready: 'ready', uncommitted: 'uncommitted', conflicts: 'conflicts', pr: 'pr', merged: 'merged' });

/** What the card's buttons do. */
export const DO = Object.freeze({
  pr: 'pr', merge: 'merge', see: 'see', discard: 'discard', commit: 'commit', update: 'update', undo: 'undo', cleanup: 'cleanup', openPr: 'open-pr',
});

/**
 * The card's state.
 * @param {{ work: Work | null, busy: boolean, merged: Merged | null, pr: PullRequest | null }} at busy: the agent is
 *   working or waits for the user
 */
export function stateOf({ work, busy, merged, pr }) {
  // Merged, until the branch holds something the merge didn't bring.
  if (merged && !work?.commits) return DONE.merged;
  if (!work || !work.exists || (!work.commits && !work.uncommitted)) return DONE.none;
  if (busy) return DONE.working;
  if (pr) return DONE.pr;
  if (work.uncommitted) return DONE.uncommitted;
  return work.conflicts?.length ? DONE.conflicts : DONE.ready;
}

/**
 * The card's buttons in a state, the suggested one first.
 * @param {string} state
 * @param {Work} work
 * @returns {string[]}
 */
export function actionsOf(state, work) {
  switch (state) {
    case DONE.ready: return [DO.pr, DO.merge, DO.see, DO.discard];
    // Nothing committed: nothing a pull request could hold.
    case DONE.uncommitted: return work.commits ? [DO.commit, DO.pr, DO.see] : [DO.commit, DO.see, DO.discard];
    case DONE.conflicts: return [DO.update, DO.pr, DO.see];
    case DONE.merged: return [DO.undo, DO.cleanup];
    case DONE.pr: return [DO.openPr, DO.see, DO.cleanup];
    default: return [];
  }
}

/**
 * @param {number} n
 * @param {string} one what one of them is called
 */
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

/**
 * What the branch holds, in a line: "2 commits, 3 files · from main".
 * @param {Work} work
 */
export const summary = work => (work.commits
  ? `${count(work.commits, 'commit')}, ${count(work.files.length, 'file')} · from ${work.base}`
  : `${count(work.uncommitted, 'file')} changed, not committed`);

/** GitHub's states of a pull request, in the card's words. @type {Record<string, string>} */
const PR_WORD = { OPEN: 'Open', MERGED: 'Merged', CLOSED: 'Closed' };
/** @type {Record<string, string>} */
const WORD = { [DONE.working]: 'Working', [DONE.ready]: 'Ready', [DONE.uncommitted]: 'Ready', [DONE.conflicts]: 'Conflicts', [DONE.merged]: 'Done' };

/**
 * The word at the card's end.
 * @param {string} state
 * @param {PullRequest | null} [pr]
 */
export const stateWord = (state, pr = null) => (state === DONE.pr ? PR_WORD[pr?.state ?? ''] ?? '' : WORD[state] ?? '');

/** How many of the files in conflict the card names. */
const NAMED = 3;

/**
 * What holds the work back, in a line; '' when nothing does.
 * @param {string} state
 * @param {Work} work
 */
export function warning(state, work) {
  if (state === DONE.uncommitted && work.commits) {
    return work.uncommitted === 1
      ? '1 file is changed and not committed. It stays out of a pull request or a merge.'
      : `${work.uncommitted} files are changed and not committed. They stay out of a pull request or a merge.`;
  }
  if (state !== DONE.conflicts || !work.conflicts) return '';
  const more = work.conflicts.length - NAMED;
  return `${count(work.conflicts.length, 'file')} would conflict with ${work.base}: ${work.conflicts.slice(0, NAMED).join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
}

/**
 * A button's words.
 * @param {string} action
 * @param {{ state: string, base: string, agent: string }} at agent: the agent's short name
 */
export function labelOf(action, { state, base, agent }) {
  switch (action) {
    case DO.pr: return state === DONE.uncommitted ? 'Open a pull request without it' : state === DONE.conflicts ? 'Open a pull request anyway' : 'Open a pull request';
    case DO.merge: return `Merge into ${base}`;
    case DO.commit: return `Ask ${agent} to commit it`;
    case DO.update: return `Ask ${agent} to update the branch`;
    case DO.discard: return 'Discard the worktree';
    case DO.undo: return 'Undo the merge';
    case DO.cleanup: return state === DONE.pr ? 'Remove the worktree now' : 'Clean up worktree';
    case DO.openPr: return 'Open on GitHub';
    default: return 'See the changes';
  }
}

/** What the agent is asked when a button asks it. */
export const PROMPT = Object.freeze({
  commit: 'Commit the changes that are not committed yet.',
  /** @param {string} base */
  update: base => `Merge the latest ${base} into this branch and resolve the conflicts.`,
});

/**
 * What the sidebar's line says in place of the branch, or null when the branch stays there.
 * @param {string} state
 * @param {Work | Merged} work
 */
export function rowLine(state, work) {
  if (state === DONE.ready) return `Ready · ${count(work.commits, 'commit')}`;
  return state === DONE.merged ? `Merged into ${work.base}` : null;
}
