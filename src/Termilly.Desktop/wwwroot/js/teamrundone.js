// @ts-check
// A done run's row in the sidebar (js/teamrows.js): once its goal looks met (Show the summary is in the notification
// center's Done) or you finished it, the row has a tick in a green circle, the size of the amber count of what needs
// you, and unfolded it no longer says no member has started.

import { ICONS } from './ui.js';
import { runIsDone } from './teamstate.js';

/** What a done run's tick says, on hover. */
export const RUN_DONE_TITLE = 'The run is done';
/** What an unfolded run with no member started says. */
export const NO_MEMBER_HTML = '<div class="tab-empty">No member has started</div>';

/**
 * The tick in a green circle on a done run's row, even while something else in it needs you.
 * @param {import('./teamstate.js').TeamRun} run
 */
export const runDoneHtml = run => (runIsDone(run)
  ? `<span class="tm-done" role="img" title="${RUN_DONE_TITLE}" aria-label="${RUN_DONE_TITLE}">${ICONS.tick}</span>`
  : '');

/**
 * Under an unfolded run: its started members' rows; with none, that none has started, unless the run is done.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {string} rows
 */
export const runMembersHtml = (run, rows) => rows || (runIsDone(run) ? '' : NO_MEMBER_HTML);
