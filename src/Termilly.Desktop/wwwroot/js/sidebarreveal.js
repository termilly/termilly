// @ts-check
// Going to a terminal from the notification center: its row shows in the sidebar's list too, so the user sees which one
// they are in. What folds it away opens and stays open: This PC, its workspace, the terminal that started it.

import { state, wsById, tabsOf, emit, persist, EVENTS } from './store.js';
import { arriveAt } from './arrived.js';
import { families } from './workerrules.js';
import { starterOf, startedFamilies } from './focusviewrules.js';
import { isFocusView } from './workspaceview.js';

/**
 * The terminal whose row folds this one's away, as the list has them (js/sidebar.js treeHtml); none for one on its own.
 * @param {Workspace} ws
 * @param {Tab} tab
 */
function folderOf(ws, tab) {
  const tabs = tabsOf(ws);
  if (isFocusView(ws)) return startedFamilies(tabs).find(f => f.children.includes(tab))?.tab;
  return families(tabs, starterOf).find(f => f.workers.includes(tab))?.tab;
}

/**
 * Opens what folds a terminal's row away in the sidebar's list; nothing for one in a window of its own.
 * @param {Tab} tab
 */
export function showInSidebar(tab) {
  const ws = wsById(tab.wsId);
  // A team run's terminals are on its page, not in the list.
  if (!ws || ws.team || tab.detached) return;
  const starter = folderOf(ws, tab);
  if (!ws.collapsed && !state.sidebar.localFolded && !starter?.workersFolded) return;
  ws.collapsed = false;
  delete state.sidebar.localFolded;
  if (starter) delete starter.workersFolded;
  emit(EVENTS.sidebar);
  persist();
}

/**
 * Goes to a terminal picked in the notification center.
 * @param {Tab} tab
 * @param {import('./newsplace.js').NewsAbout} [about]
 */
export function arriveFromInbox(tab, about) {
  showInSidebar(tab);
  arriveAt(tab, about);
}
