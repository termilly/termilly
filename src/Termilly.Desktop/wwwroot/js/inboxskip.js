// @ts-check
// When a terminal's news goes to the notification center (Settings › Notifications, js/inbox.js): always, or only while
// the terminal, its workspace or Termilly isn't in focus. Only rules here, no page, so they can be tested on their own.

import { STATUS } from './inboxhistory.js';
import { SETTING_VALUES } from './constants.js';

const { centerWhen } = SETTING_VALUES;

/** What the user is in now, seen from one terminal. @typedef {{ terminal: boolean, workspace: boolean, app: boolean }} InFocus */

/**
 * Whether a terminal's news stays out for now.
 * @param {string} when the setting, one of SETTING_VALUES.centerWhen
 * @param {InFocus} inFocus
 * @param {boolean} always the terminal's own Always send notifications
 */
export function staysOut(when, inFocus, always) {
  if (always) return false;
  if (when === centerWhen.terminal) return inFocus.terminal;
  if (when === centerWhen.workspace) return inFocus.workspace;
  return when === centerWhen.app && inFocus.app;
}

/**
 * What a terminal says now, and whether it stays out for now (staysOut).
 * @typedef {{ tabId: string, key: string, status: string, out: boolean }} Said
 */

/**
 * Which news stays out. What needs the user stays out only while they're there, so it comes in once they leave it
 * unanswered. A finish or an error goes by where the user was as it happened: one kept out then stays out for good,
 * even if the setting is changed after.
 */
export function focusSkips() {
  /** The finish or error each terminal said that was kept out (its key). @type {Map<string, string>} */
  const keptOut = new Map();
  return {
    /** @param {Said} said */
    skips({ tabId, key, status, out }) {
      if (status === STATUS.needs) return out;
      if (keptOut.get(tabId) === key) return true;
      if (out) keptOut.set(tabId, key);
      return out;
    },
    /** @param {string} tabId a closed terminal */
    forget: tabId => keptOut.delete(tabId),
  };
}
