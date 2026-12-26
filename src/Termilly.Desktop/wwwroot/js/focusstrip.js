// @ts-check
// The strip over the terminal in Focus (js/focuslayer.js draws it): a click goes to a terminal, a right-click opens its
// menu, as in the sidebar.

import { state } from './store.js';
import { focusTab } from './panes.js';
import { openTabMenu } from './tabmenu.js';
import { FOCUS_TAB } from './focuslayer.js';
import { byId, targetOf, WORKSPACE_ID } from './dom.js';

/** The terminal whose button in the strip an event is on. @param {Event} e */
const stripTabOf = e => state.tabs.get(targetOf(e).closest(`[${FOCUS_TAB}]`)?.getAttribute(FOCUS_TAB) ?? '');

const container = byId(WORKSPACE_ID);
container.addEventListener('click', e => {
  const tab = stripTabOf(e);
  if (tab) focusTab(tab);
});
container.addEventListener('contextmenu', e => {
  const tab = stripTabOf(e);
  if (!tab) return;
  e.preventDefault();
  openTabMenu(tab, { x: e.clientX, y: e.clientY });
});
