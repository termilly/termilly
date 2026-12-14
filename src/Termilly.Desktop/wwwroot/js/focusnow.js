// @ts-check
// What the user is in now, seen from one terminal: the terminal itself, its workspace, Termilly. The notification center
// (js/inbox.js) and the sounds (js/sounds.js) go by it, each with its own setting (js/inboxskip.js staysOut).

import { state } from './store.js';
import { focusedTab, isCovered } from './panes.js';
import { windowInFront } from './windowshown.js';
import { openDocuments } from './windows.js';

/** Whether a terminal is in a window of its own that has the focus. @param {Tab} tab */
const ownWindowInFocus = tab => !!tab.detached && !!tab.view?.el.ownerDocument.hasFocus();

/**
 * What the user is in now, seen from a terminal: the terminal itself, its workspace (in the main window with no page,
 * such as a team run's, over it, or one of its terminals in a window of its own), and Termilly (any of its windows).
 * @param {Tab} tab
 * @returns {import('./inboxskip.js').InFocus}
 */
export function inFocus(tab) {
  const main = windowInFront() && document.hasFocus();
  const layout = main && !isCovered() && tab.wsId === state.activeId;
  return {
    terminal: tab.detached ? ownWindowInFocus(tab) : layout && !tab.setAside && focusedTab() === tab,
    workspace: layout || [...state.tabs.values()].some(t => t.wsId === tab.wsId && ownWindowInFocus(t)),
    app: main || openDocuments().some(doc => doc !== document && doc.hasFocus()),
  };
}
