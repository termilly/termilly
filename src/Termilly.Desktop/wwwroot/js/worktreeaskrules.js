// @ts-check
// When the done card of an agent's worktree (js/worktreedone.js) waits on the user: a turn ended and its branch holds
// work nobody has placed yet. That is a row under Needs you (js/worktreeasks.js), until the work has a place, the
// agent gets its next prompt, or the row is acknowledged. Rules only: no page.

import { DONE, count } from './worktreedonerules.js';

/** @typedef {import('./worktreedonerules.js').Work} Work */
/**
 * What a worktree's card asked last, saved with its terminal. work: what the branch held then (workKey), so the same
 * work isn't asked about twice; at, turn: when the turn ended, and its row's key (inboxanswered.js noteKey); says: the
 * row's words; open: it still waits.
 * @typedef {{ work: string, at: number, turn: string, says: string, open: boolean }} WorkAsk
 */
/** A turn that ended. @typedef {{ turn: string, at: number }} TurnEnd */

/** The card's states that wait for the user to say where the work goes. @type {Set<string>} */
const ASKING = new Set([DONE.ready, DONE.uncommitted, DONE.conflicts, DONE.again]);
const QUESTION = 'Where does the work go?';
/** What the branch holds is counted in, after a merge and else. */
const COMMIT = Object.freeze({ new: 'new commit', any: 'commit' });

/** What a branch holds, to tell whether a later turn changed it. @param {Work} work */
export const workKey = work => [work.head, work.uncommitted, ...(work.editedAt ? [work.editedAt] : [])].join(':');

/**
 * The row's words: what the branch holds, and the card's question.
 * @param {string} state
 * @param {Work} work
 */
export function askWords(state, work) {
  if (!work.commits) return `${count(work.uncommitted, 'file')} changed, not committed. ${QUESTION}`;
  const commits = count(work.commits, state === DONE.again ? COMMIT.new : COMMIT.any);
  if (state === DONE.conflicts) return `${commits}, ${count(work.conflicts?.length ?? 0, 'file')} in conflict. ${QUESTION}`;
  return `${commits} ready. ${QUESTION}`;
}

/**
 * What the card asks after a look at the branch. Only a turn that ended asks anew, and only about work that wasn't
 * asked about before. While the agent works, or when git couldn't say, what it asked stays as it is.
 * @param {WorkAsk | null} ask what it asked before
 * @param {{ state: string, work: Work | null, ended: TurnEnd | null }} look
 * @returns {WorkAsk | null}
 */
export function askAfterLook(ask, { state, work, ended }) {
  if (state === DONE.working || (!work && state !== DONE.merged)) return ask;
  if (!work || !ASKING.has(state)) return ask?.open ? { ...ask, open: false } : ask;
  const key = workKey(work);
  const says = askWords(state, work);
  if (ended && ask?.work !== key) return { work: key, ...ended, says, open: true };
  return ask?.open ? { ...ask, ...(ended ? { turn: ended.turn } : {}), says } : ask;
}

/**
 * The user answered: what the branch holds now isn't asked about again.
 * @param {WorkAsk} ask
 * @param {Work | null} work
 * @returns {WorkAsk}
 */
export const answeredAsk = (ask, work) => ({ ...ask, work: work ? workKey(work) : ask.work, open: false });

/**
 * The user's next prompt came before git said what the turn left: that work is answered before it was asked about.
 * @param {Work} work
 * @param {TurnEnd} ended
 * @returns {WorkAsk}
 */
export const passedAsk = (work, ended) => ({ work: workKey(work), ...ended, says: '', open: false });
