// @ts-check
// The done card of an agent in a worktree (research/mockups/worktrees, Done A): under the agent's last answer, what
// its branch holds and where the work goes. Which state the card is in, its words and its buttons. Rules only: no page.

/**
 * What a worktree's branch holds (WorktreeWork.cs): against `base`, the branch the repository's folder is on.
 * conflicts: the files a merge would conflict in; null when git can't say. from, head: the commits the branch parted
 * at and stands at. baseOnRemote: a remote has the base branch; behind: the base's commits the branch doesn't have;
 * ahead: the base's commits the remote's copy doesn't have (none without one); editedAt: when the files not committed
 * were last edited; merging: a merge is under way in its folder, not committed or aborted yet.
 * @typedef {{ branch: string, base: string, from: string, head: string, commits: number, files: { path: string, added: number, removed: number }[],
 *   uncommitted: number, conflicts: string[] | null, exists: boolean, baseOnRemote?: boolean, behind?: number, ahead?: number | null, editedAt?: number, merging?: boolean }} Work
 */
/**
 * A merge done from the card: where the branch it went into is now and was before (what Undo puts it back to; none for
 * a merge from before it was kept), how many commits it brought, how it got there (WorktreeMerger.cs MergePlaces), and
 * where the agent's branch was then: the next round's commits are counted from there. at: when it was made (none for a
 * merge from before that was kept); left: how many files weren't committed then. tasks: the To do tasks it finished.
 * @typedef {{ commit: string, base: string, commits: number, before?: string, place?: string, head?: string, at?: number, left?: number, tasks?: string[] }} Merged
 */
/** The branch's pull request, as GitHub says. @typedef {{ number: number, url: string, state: string }} PullRequest */

/**
 * The card's states. none: no card (the branch holds nothing yet). working: the agent is at it. ready: all
 * committed, merges cleanly. uncommitted: files changed and not committed. conflicts: a merge would conflict.
 * pr: the branch has a pull request. merged: merged from the card. again: merged, and commits came after it (counted
 * since the merge).
 */
export const DONE = Object.freeze({ none: 'none', working: 'working', ready: 'ready', uncommitted: 'uncommitted', conflicts: 'conflicts', pr: 'pr', merged: 'merged', again: 'again' });

/** A merge's second button, beside Merge (or Merge the new commits): it closes the terminal too. */
export const MERGE_AND_CLOSE = 'Merge and close';

/** What the card's buttons do. */
export const DO = Object.freeze({
  pr: 'pr', merge: 'merge', see: 'see', discard: 'discard', commit: 'commit', update: 'update', undo: 'undo', cleanup: 'cleanup', openPr: 'open-pr',
  keep: 'keep', mergeNew: 'merge-new', mergeNewClose: 'merge-new-close', updateBranch: 'update-branch', resolve: 'resolve', finishMerge: 'finish-merge',
});

/**
 * Whether files were changed after a merge and aren't committed; those it left out were there before.
 * @param {Merged} merged
 * @param {Work | null} work
 */
const changedSince = (merged, work) => !!merged.at && !!work?.uncommitted
  // A deleted file has no time of its own: the count tells.
  && ((work.editedAt ?? 0) > merged.at || (merged.left !== undefined && work.uncommitted !== merged.left));

/**
 * The card's state.
 * @param {{ work: Work | null, busy: boolean, merged: Merged | null, pr: PullRequest | null }} at busy: the agent is
 *   working or waits for the user
 */
export function stateOf({ work, busy, merged, pr }) {
  // Merged, until the branch holds something the merge didn't bring.
  if (merged && !work?.commits && !changedSince(merged, work)) return DONE.merged;
  if (!work || !work.exists || (!work.commits && !work.uncommitted)) return DONE.none;
  if (busy) return DONE.working;
  if (pr) return DONE.pr;
  if (work.uncommitted) return DONE.uncommitted;
  if (work.conflicts?.length) return DONE.conflicts;
  return merged ? DONE.again : DONE.ready;
}

/**
 * Whether the branch holds something it didn't before: a new commit, or files changed (again) and not committed.
 * Keep working folds the card until it does.
 * @param {Work | null} before
 * @param {Work | null} now
 */
export const holdsNew = (before, now) => !!now && (!before || now.head !== before.head
  || now.uncommitted !== before.uncommitted || (now.editedAt ?? 0) !== (before.editedAt ?? 0));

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
    case DONE.merged: return [DO.keep, DO.cleanup, DO.undo];
    case DONE.again: return [DO.mergeNew, DO.mergeNewClose, DO.keep, DO.see];
    case DONE.pr: return [DO.openPr, DO.see, DO.cleanup];
    default: return [];
  }
}

/**
 * @param {number} n
 * @param {string} one what one of them is called
 */
export const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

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
const WORD = { [DONE.working]: 'Working', [DONE.ready]: 'Ready', [DONE.uncommitted]: 'Ready', [DONE.conflicts]: 'Conflicts', [DONE.merged]: 'Done', [DONE.again]: 'Ready' };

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
 * @param {{ state: string, base: string, agent: string, commits?: number }} at agent: the agent's short name; commits:
 *   how many are new since a merge
 */
export function labelOf(action, { state, base, agent, commits = 0 }) {
  switch (action) {
    case DO.pr: return state === DONE.uncommitted ? 'Open a pull request without it' : state === DONE.conflicts ? 'Open a pull request anyway' : 'Open a pull request';
    case DO.merge: return `Merge into ${base}`;
    case DO.commit: return `Ask ${agent} to commit it`;
    case DO.update: return `Ask ${agent} to update the branch`;
    case DO.discard: return 'Discard the worktree';
    case DO.undo: return 'Undo the merge';
    case DO.cleanup: return state === DONE.pr ? 'Remove the worktree now' : state === DONE.merged ? 'Clean up' : 'Clean up worktree';
    case DO.openPr: return 'Open on GitHub';
    case DO.keep: return 'Keep working';
    case DO.mergeNew: return commits === 1 ? 'Merge the new commit' : `Merge the ${commits} new commits`;
    case DO.mergeNewClose: return MERGE_AND_CLOSE;
    case DO.updateBranch: return 'Update the branch';
    case DO.resolve: return 'Resolve in Git';
    case DO.finishMerge: return `Ask ${agent} to finish it`;
    default: return 'See the changes';
  }
}

/**
 * Under a merge: whether the branch it went into is pushed. Its remote's copy is behind by so many commits, or it has none.
 * @param {Work} work
 */
export function mergedNote(work) {
  if (!work.baseOnRemote) return `Not pushed. ${work.base} isn’t on origin.`;
  return work.ahead ? `Not pushed. ${work.base} is ${count(work.ahead, 'commit')} ahead of origin.` : '';
}

/**
 * The card after a merge, when the agent went on: what came since, and where the merge went.
 * @param {Work} work counted since the merge
 * @param {string} base
 */
export const againSummary = (work, base) => `${count(work.commits, 'new commit')} since the merge · into ${base}`;

/**
 * The base moved on while the agent worked: how far, for Update the branch; '' when it didn't.
 * @param {Work} work
 */
export const behindLine = work => (work.behind ? `${work.base} has ${count(work.behind, 'new commit')}` : '');

/** What the card says while the user resolves its conflicts in Git. @param {string} base */
export const mergingLine = base => `The conflicts with ${base} are open in Git. Commit or abort the merge there.`;

/** The card's checkbox and its setting (Settings › Agents › Worktrees) are called the same. */
export const ALWAYS_UPDATE = 'Always update the branch first';

/** What the agent is asked when a button asks it. */
export const PROMPT = Object.freeze({
  commit: 'Commit the changes that are not committed yet.',
  /** @param {string} base */
  update: base => `Merge the latest ${base} into this branch and resolve the conflicts.`,
  finishMerge: 'A merge is under way in this worktree. Resolve the conflicts that are left and commit the merge.',
});

/**
 * What the sidebar's branch mark says of the work in its hover, or null when there is nothing to say.
 * @param {string} state
 * @param {Work | Merged} work
 */
export function rowLine(state, work) {
  if (state === DONE.ready || state === DONE.again) return `Ready · ${count(work.commits, 'commit')}`;
  return state === DONE.merged ? `Merged into ${work.base}` : null;
}

/**
 * Where a file is now: git names a moved one by both its places ("src/{a.js => b.js}", "a.js => b.js").
 * @param {string} path
 */
export const placeOf = path => path.replace(/\{[^{}]* => ([^{}]*)\}/, (_, now) => now).replace(/^.* => /, '').replace(/\/{2,}/, '/');
