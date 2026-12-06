// @ts-check
// Skip terminals in view (Settings › Notifications): what a terminal on screen says stays out of the notification
// center (js/inbox.js). Only rules here, no page, so they can be tested on their own.

import { STATUS } from './inboxhistory.js';

/**
 * Whether a terminal shows in its workspace's layout: it has a place of its own, or it's the tab its group shows.
 * @param {{ active: string } | null} group the tab group it's in, if any
 * @param {string} tabId
 */
export const shownInLayout = (group, tabId) => !group || group.active === tabId;

/**
 * What a terminal says now, whether the user can see it, and whether Skip terminals in view is on.
 * @typedef {{ tabId: string, key: string, status: string, onScreen: boolean, on: boolean }} Said
 */

/**
 * Which news stays out. What needs the user stays out only while its terminal is on screen, so it comes in once they
 * look away unanswered. A finish or an error goes by where it happened: one seen as it happened stays out for good,
 * even if the setting is turned off after.
 */
export function inViewSkips() {
  /** The finish or error each terminal said on screen (its key). @type {Map<string, string>} */
  const seenAsItHappened = new Map();
  return {
    /** @param {Said} said */
    skips(said) {
      const skip = said.on && said.onScreen;
      if (said.status === STATUS.needs) return skip;
      if (seenAsItHappened.get(said.tabId) === said.key) return true;
      if (skip) seenAsItHappened.set(said.tabId, said.key);
      return skip;
    },
    /** @param {string} tabId a closed terminal */
    forget: tabId => seenAsItHappened.delete(tabId),
  };
}
