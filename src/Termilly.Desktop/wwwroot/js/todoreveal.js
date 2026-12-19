// @ts-check
// What has to give way for a task to be seen in its list, when something else asks To do to show it (From To do on a
// team's plan): the Create a GitHub issue form, the search, the tag filter, a folded Active or Done. Then its row gets the
// focus, once the panel is where it's seen. Nothing of the page in it; js/todopanel.js does it.

import { withTags, taskMatches, inPlace } from './todolist.js';

/**
 * How the list is shown now.
 * @typedef {{ query: string, picked: string[], settled: Set<string>, showDone: boolean, hideActive: boolean, issueOpen: boolean }} ListView
 */

/**
 * What changes so the task shows: only what hides it.
 * @typedef {{ closeIssue: boolean, clearSearch: boolean, clearTags: boolean, openActive: boolean, openDone: boolean }} RevealSteps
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
    closeIssue: view.issueOpen, // it covers the whole list
    clearSearch,
    clearTags,
    openActive: !searched && !inDone && view.hideActive,
    openDone: !searched && inDone && !view.showDone,
  };
}

/**
 * Where the focus goes when the panel takes it: the row of a task asked for, when the panel was still on its way into
 * its own window as it was shown (its window gives the focus once it's there), else the add field.
 */
export class RevealFocus {
  /** @type {string | null} */
  #waiting = null;

  /**
   * @param {(id: string) => void} focusRow scrolls to a task's row and focuses it
   * @param {() => void} focusAdd the add field
   */
  constructor(focusRow, focusAdd) {
    this.focusRow = focusRow;
    this.focusAdd = focusAdd;
  }

  /**
   * A task to show: at once, or once the panel is in its window (`away`).
   * @param {string} id
   * @param {boolean} away
   */
  reveal(id, away) {
    if (away) this.#waiting = id;
    else this.focusRow(id);
  }

  /** The panel takes the focus: the task waiting for it, once, else the add field. */
  focus() {
    const id = this.#waiting;
    this.#waiting = null;
    if (id) this.focusRow(id);
    else this.focusAdd();
  }
}
