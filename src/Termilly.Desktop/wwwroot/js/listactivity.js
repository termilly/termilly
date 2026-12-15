// @ts-check
// What the workspace list shows a terminal doing: its activity (store.js activityOf), or that its done card
// (js/worktreedone.js) waits for the user, as the notification center says. The list's filter, its Needs you group and
// the paired computers' lists go by it too. The terminal's own pane doesn't: its pulsing border is for an agent that
// stands still, and the card is in view there.

import { activityOf, ACTIVITY } from './store.js';
import { askIn } from './worktreeasks.js';

/** @typedef {import('./store.js').Activity} Activity */

/**
 * @param {Tab} tab
 * @returns {Activity | null}
 */
export function listActivityOf(tab) {
  const own = activityOf(tab);
  if (own?.kind === ACTIVITY.needs) return own;
  const says = askIn(tab);
  return says === null ? own : { kind: ACTIVITY.needs, title: says };
}
