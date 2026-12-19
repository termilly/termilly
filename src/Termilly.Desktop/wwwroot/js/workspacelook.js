// @ts-check
// How workspaces look (Settings › Appearance › Layout): their colour dots (the sidebar's in Normal, the dock's in
// Minimal), their names in their own colours, the line that ties a workspace's terminals to it in the sidebar, and how the sidebar marks where you are
// (css/sidebarmark.css). Off, the root element's classes hide the dots and the line (css/sidebar.css, css/minimal.css,
// css/titlebar.css, css/menus.css); detached windows take the page's root classes along.

import { state, on, EVENTS } from './store.js';
import { SETTING_VALUES } from './constants.js';

/** The root element's classes for what's turned off. */
const NO_DOTS = 'no-ws-dots';
const NO_LINES = 'no-tree-lines';
/** And for Colour names, turned on. */
const NAME_COLORS = 'ws-name-colors';

/** Whether workspaces show their colour dots. */
export const showsWorkspaceDots = () => state.settings.interface.workspaceDots !== false;

function apply() {
  document.documentElement.classList.toggle(NO_DOTS, !showsWorkspaceDots());
  document.documentElement.classList.toggle(NAME_COLORS, !!state.settings.interface.workspaceNameColors);
  document.documentElement.classList.toggle(NO_LINES, state.settings.interface.treeLines === false);
  document.documentElement.dataset.sidebarMark = state.settings.interface.sidebarMark ?? SETTING_VALUES.sidebarMark.default;
  document.documentElement.dataset.workspaceMark = state.settings.interface.workspaceMark ?? SETTING_VALUES.workspaceMark.default;
}

apply();
on(EVENTS.settings, apply);
