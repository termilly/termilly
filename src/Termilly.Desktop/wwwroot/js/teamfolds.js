// @ts-check
// What's folded on a team run's page, per run: Tasks and Activity. No page here. Showing the first terminal folds
// both to give it room and hiding the last opens them again, each unless you folded or opened it meanwhile.

import { state, on, persist, EVENTS, TEAM_FOLD_USUAL } from './store.js';
import { teams } from './teamstate.js';

/** @typedef {import('./store.js').TeamFold} TeamFold */
/** @typedef {'tasks' | 'activity'} FoldPart */

/** What folds. */
export const FOLD_PART = Object.freeze({ tasks: 'tasks', activity: 'activity' });

/**
 * A run's folds after its terminals were looked at: only the first shown and the last hidden change anything.
 * @param {TeamFold} fold
 * @param {boolean} shown whether any terminal is on the run's page
 * @returns {TeamFold}
 */
function afterTerminals(fold, shown) {
  if (shown === fold.shown) return fold;
  if (shown) return { tasks: false, activity: false, shown, autoTasks: fold.tasks, autoActivity: fold.activity };
  return { tasks: fold.tasks || fold.autoTasks, activity: fold.activity || fold.autoActivity, shown, autoTasks: false, autoActivity: false };
}

/**
 * A run's folds after you folded or opened a part: your choice now wins over the terminals'.
 * @param {TeamFold} fold
 * @param {FoldPart} part
 * @param {boolean} open
 * @returns {TeamFold}
 */
const afterChoice = (fold, part, open) => ({ ...fold, [part]: open, [part === FOLD_PART.tasks ? 'autoTasks' : 'autoActivity']: false });

/** A run's folds: tasks and activity say whether each is open. @param {string} run */
export const foldsOf = run => state.teamFolds[run] ?? TEAM_FOLD_USUAL;

/** @param {string} run @param {TeamFold} fold */
function keep(run, fold) {
  if (fold === foldsOf(run)) return;
  state.teamFolds[run] = fold;
  persist();
}

/** You folded or opened Tasks or Activity. @param {string} run @param {FoldPart} part @param {boolean} open */
export const setOpen = (run, part, open) => keep(run, afterChoice(foldsOf(run), part, open));

/** Called as the run's page is drawn. @param {string} run @param {boolean} shown */
export const noteTerminals = (run, shown) => keep(run, afterTerminals(foldsOf(run), shown));

// Folds of runs that are gone go too; only once the host has said which runs there are.
on(EVENTS.teams, () => {
  if (!teams.loaded) return;
  const there = new Set(teams.runs.map(r => r.id));
  const gone = Object.keys(state.teamFolds).filter(run => !there.has(run));
  for (const run of gone) delete state.teamFolds[run];
  if (gone.length) persist();
});
