// @ts-check
// Toolbar shape (Settings › Appearance › Layout, with Toolbar style: Workspace icon): what a click on Termilly's logo
// opens the hidden title bar as (js/titlebarhover.js). The bar is css/titlebarhover.css's; the other three are the same
// title bar with its own buttons stood in a list (css/toolbarform.css): tiles by the logo, a drawer in the sidebar, or a
// panel from the window's left edge. From the status bar's logo they open upwards, from the sidebar's downwards. This
// says which one is due, stands the buttons in it, and works out where it goes.

import { state, on, EVENTS } from './store.js';
import { setTopHome } from './toolbar.js';
import { titleBarHeld, TITLEBAR_HOLD } from './titlebarhold.js';
import { opensFromStatusBar } from './toolbarstyle.js';
import { toolName, shortToolName, toolKeys } from './toolnames.js';
import { overlayScrollbar } from './overlayscroll.js';
import { byId, DOCK_SIDE, SEARCH_BOX_ID, TOOLBAR, TOOLS_LIST } from './dom.js';
import { SETTING_VALUES } from './constants.js';

const { toolbarForm } = SETTING_VALUES;

/** How far under the logo each form starts, and how far left of the logo's button (px): its first button is under the logo. */
const BAR_UNDER_PX = 5;
const UNDER_PX = 6;
const BESIDE_PX = 4;

/** The buttons' list, which scrolls in a window too short for it, in a frame that holds its scrollbar. */
const list = document.createElement('div');
list.className = TOOLS_LIST.slice(1);
const frame = document.createElement('div');
frame.className = 'titlebar-tools';
frame.append(list);
overlayScrollbar(list);

/** Whether a broadcast or the tour keeps it open, which is for long. */
const staysOpen = () => titleBarHeld(TITLEBAR_HOLD.broadcast) || titleBarHeld(TITLEBAR_HOLD.tour);

/** Whether it opens upwards, from the status bar. Not while it stays open: over the terminals' last lines it would cover what's typed. */
export const opensUp = () => opensFromStatusBar() && !staysOpen();

/** What it opens as now: a bar, which covers the least, while it stays open. */
export const formNow = () => (staysOpen() ? toolbarForm.bar
  : state.settings.interface.toolbarForm ?? toolbarForm.default);

/** Gives each button its name and shortcut for the stylesheet to show. @param {string} form */
function labelTools(form) {
  const nameOf = form === toolbarForm.panel ? toolName : shortToolName;
  // Also those docked on another edge, which can be dragged in while it's open.
  for (const tool of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(`${TOOLBAR} > .tool`))) Object.assign(tool.dataset, { name: nameOf(tool), keys: toolKeys(tool) });
}

/** As it opens, or becomes another form while it's open: from its first button again, each with its name and shortcut. @param {string} form */
export function readyForm(form) {
  if (form === toolbarForm.bar) return;
  list.scrollTop = 0;
  labelTools(form);
}

// A shortcut changed in Settings › Keyboard while it's open.
on(EVENTS.settings, () => {
  const form = document.body.dataset.toolbarForm;
  if (form) labelTools(form);
});

/**
 * The title bar as a form, its buttons in the list, or as it is without one. Returns whether that's another one than before.
 * @param {string} form
 */
export function standAs(form) {
  const body = document.body;
  const changed = (body.dataset.toolbarForm ?? toolbarForm.bar) !== form;
  if (form === toolbarForm.bar) {
    delete body.dataset.toolbarForm;
    // From the status bar its menus open upwards.
    setTopHome(opensUp() ? { el: null, side: DOCK_SIDE.bottom } : null);
    frame.remove();
    return changed;
  }
  if (!frame.isConnected) byId(SEARCH_BOX_ID).after(frame);
  body.dataset.toolbarForm = form;
  // A panel's menus open beside it, the others' under their button.
  setTopHome({ el: list, side: form === toolbarForm.panel ? DOCK_SIDE.left : DOCK_SIDE.top });
  return changed;
}

/**
 * Where a form goes from the status bar's logo (px, `bottom` from the window's bottom edge): over the logo, the drawer at
 * the sidebar's foot, the panel down to the status bar. The drawer is as wide as the sidebar, also while that is closed.
 * @param {string} form
 * @param {{ left: number }} logo
 * @param {{ left: number, width: number }} head the Workspaces bar
 * @param {{ sidebar: number | null, bar: number, window: number }} edges the open sidebar's bottom (null: closed), the
 *   status bar's top, and the window's height
 * @returns {{ left: number, bottom: number, width?: number }}
 */
export function placeOver(form, logo, head, edges) {
  const above = (/** @type {number} */ y) => Math.round(edges.window) - Math.round(y);
  const left = Math.round(logo.left) - BESIDE_PX;
  const over = above(edges.bar) + UNDER_PX;
  switch (form) {
    case toolbarForm.tiles: return { left, bottom: over };
    case toolbarForm.drawer: return { left: Math.round(head.left), bottom: edges.sidebar === null ? over : above(edges.sidebar), width: Math.round(head.width) };
    case toolbarForm.panel: return { left: 0, bottom: above(edges.bar) };
    default: return { left, bottom: above(edges.bar) + BAR_UNDER_PX };
  }
}

/**
 * Where a form goes from the sidebar's logo (px), and the drawer's width: the sidebar's, inside its border, also while that is closed.
 * @param {string} form
 * @param {{ left: number, bottom: number }} logo
 * @param {{ left: number, bottom: number, width: number }} head the Workspaces bar
 * @param {boolean} sidebarOpen
 * @returns {{ left: number, top: number, width?: number }}
 */
export function placeOf(form, logo, head, sidebarOpen) {
  const under = Math.round(logo.bottom) + UNDER_PX;
  const left = Math.round(logo.left) - BESIDE_PX;
  switch (form) {
    case toolbarForm.tiles: return { left, top: under };
    case toolbarForm.drawer: return { left: Math.round(head.left), top: sidebarOpen ? Math.round(head.bottom) : under, width: Math.round(head.width) };
    case toolbarForm.panel: return { left: 0, top: 0 };
    default: return { left, top: Math.round(logo.bottom) + BAR_UNDER_PX };
  }
}
