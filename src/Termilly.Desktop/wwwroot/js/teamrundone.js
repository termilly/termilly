// @ts-check
// A done run's row in the sidebar (js/teamrows.js): once its goal looks met (Show the summary is in the notification
// center's Done) or you finished it, the row has the green tick a terminal whose agent finished has, and unfolded it
// no longer says no member has started.

import { activityHtml, MINI_ACTIVITY } from './ui.js';
import { ACTIVITY } from './store.js';
import { runIsDone, asksOf } from './teamstate.js';

/** What a done run's tick says, on hover. */
export const RUN_DONE_TITLE = 'The run is done';
/** What an unfolded run with no member started says. */
export const NO_MEMBER_HTML = '<div class="tab-empty">No member has started</div>';

/**
 * The green tick on a done run's row; not while something in it needs you.
 * @param {import('./teamstate.js').TeamRun} run
 */
export const runDoneHtml = run => (runIsDone(run) && !asksOf(run).length ? activityHtml({ kind: ACTIVITY.done, title: RUN_DONE_TITLE }, MINI_ACTIVITY) : '');

/**
 * Under an unfolded run: its started members' rows; with none, that none has started, unless the run is done.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {string} rows
 */
export const runMembersHtml = (run, rows) => rows || (runIsDone(run) ? '' : NO_MEMBER_HTML);
