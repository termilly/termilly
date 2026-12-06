// @ts-check
// What has to give way for a task to be seen in its list, when something else asks To do to show it (From To do on a
// team's plan): the search, the tag filter, a folded Active or Done. Nothing of the page in it; js/todopanel.js does it.

import { withTags, taskMatches, inPlace } from './todolist.js';

/**
 * How the list is shown now.
 * @typedef {{ query: string, picked: string[], settled: Set<string>, showDone: boolean, hideActive: boolean }} ListView
 */

/**
 * What changes so the task shows: only what hides it.
 * @typedef {{ clearSearch: boolean, clearTags: boolean, openActive: boolean, openDone: boolean }} RevealSteps
 */

/**
 * @param {TodoTask} task
 * @param {ListView} view
 * @returns {RevealSteps}
 */
export function revealSteps(task, view) {
  const clearTags = !withTags([task], view.picked).length;
  const clearSearch = !!view.query && !taskMatches(task, view.query);
  // A search shows what it finds, wherever it is; once it's gone, the folds count.
  const searched = !!view.query && !clearSearch;
  const inDone = !inPlace([task], view.settled).main.length;
  return {
    clearSearch,
    clearTags,
    openActive: !searched && !inDone && view.hideActive,
    openDone: !searched && inDone && !view.showDone,
  };
}
