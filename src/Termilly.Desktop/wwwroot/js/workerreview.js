// @ts-check
// A worker's branch reviewed before its report goes on (research/mockups/worker-children, review when starting): the
// reviewer named in start_worker, or the workspace's (its menu: Review worker branches), reads the branch as Review first
// does (js/worktreereview.js). No problems: the starter is woken with the report and the card comes to the user.
// Problems: the notes go back to the worker once; after that, the card comes with them (Fix them with).

import { state } from './store.js';
import { agentKind } from './agentkinds.js';
import { typeToAgent } from './agenttyping.js';
import { startReview, dropReview } from './worktreereview.js';
import { notesLine, fixNotesPrompt } from './worktreereviewrules.js';
import { baseOf } from './worktreedone.js';
import { readGuides } from './guides.js';
import { WORKER_STATE, REVIEW_NEXT, afterReview, fixRound, openNotesLine } from './workerrules.js';

/** @typedef {Tab & { worker: WorkerInfo }} Worker */
/** @typedef {import('./worktreereview.js').Review} Review */

/** Said to a worker after the notes to fix. */
const REPORT_AGAIN = ' Then call report_back again with what you changed.';

/**
 * What a worker's review leads to, told back to workers.js.
 * @typedef {{ changed: () => void, passOn: (reviewed: string) => void }} Then
 */

/**
 * Starts the review of a worker's branch; the worker waits in review meanwhile.
 * @param {Worker} tab
 * @param {Then} then changed: the worker's row and card are drawn again; passOn: its report goes to its starter, with
 *   what the review found
 */
export function reviewBranch(tab, then) {
  const wt = tab.worktree;
  const reviewer = tab.worker.review;
  if (!wt || !reviewer) return void then.passOn('');
  tab.worker = { ...tab.worker, state: WORKER_STATE.reviewing };
  // Against the branch it came from, as the card holds it: with no base named, the one its repository has checked out.
  // Its reviewer gets the worktree's guides as they are now (Settings › Agents › Guides).
  void Promise.all([baseOf(tab), readGuides(wt.path)]).then(([base]) => {
    // Closed meanwhile, its report went on (js/workers.js ended).
    if (!state.tabs.has(tab.id) || tab.worker.state !== WORKER_STATE.reviewing) return;
    // Nothing to read it against: the report goes on unreviewed rather than with a review of nothing.
    if (!base) return void passOnUnreviewed(tab, agentKind(reviewer).short, then);
    startReview(tab, wt, base, then.changed, { pick: { agent: reviewer, model: '', effort: '' }, done: review => reviewed(tab, review, then) });
  });
}

/** What a report says of a review that didn't come. @param {string} name the reviewer's */
const unreviewed = name => `${name} stopped without a review`;

/**
 * The report goes on with no review.
 * @param {Worker} tab
 * @param {string} name the reviewer's
 * @param {Then} then
 */
function passOnUnreviewed(tab, name, then) {
  tab.worker = { ...tab.worker, state: WORKER_STATE.done, reviewed: unreviewed(name) };
  then.passOn(unreviewed(name));
}

/**
 * The review is over: the report goes on, or the notes go back to the worker.
 * @param {Worker} tab
 * @param {Review} review
 * @param {Then} then
 */
function reviewed(tab, review, then) {
  if (tab.worker?.state !== WORKER_STATE.reviewing) return;
  const name = agentKind(review.pick.agent).short;
  const notes = review.notes;
  const said = notes ? notesLine(name, notes).replace(/\.$/, '') : unreviewed(name);
  const next = afterReview({ rounds: tab.worker.rounds ?? 0, problems: !!notes && !notes.agrees, gone: !!tab.worker.gone });
  if (next === REVIEW_NEXT.fix && notes) {
    dropReview(tab);
    tab.worker = fixRound(tab.worker);
    void typeToAgent(tab, fixNotesPrompt(notes, null) + REPORT_AGAIN);
    return then.changed();
  }
  // Nothing to fix: the done card shows. Notes left: the review's card does, with Fix them with.
  if (next === REVIEW_NEXT.done) dropReview(tab);
  tab.worker = { ...tab.worker, state: WORKER_STATE.done, reviewed: said };
  then.passOn(next === REVIEW_NEXT.user && notes ? openNotesLine(name, notes) : said);
}
