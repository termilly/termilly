// @ts-check
// Toolbar shape (Settings › Appearance › Layout, with Toolbar style: Workspace icon): what a click on Termilly's logo
// opens the hidden title bar as (js/titlebarhover.js). The bar is css/titlebarhover.css's; the other three are the same
// title bar with its own buttons stood in a list (css/toolbarform.css): tiles under the logo, a drawer under the
// Workspaces bar, or a panel from the window's left edge. This says which one is due, stands the buttons in it, and
// works out where it goes.

import { state, on, EVENTS } from './store.js';
import { setTopHome } from './toolbar.js';
import { titleBarHeld, TITLEBAR_HOLD } from './titlebarhold.js';
import { toolName, shortToolName, toolKeys } from './toolnames.js';
import { overlayScrollbar } from './overlayscroll.js';
import { byId, DOCK_SIDE, SEARCH_BOX_ID, TOOLBAR, TOOLS_LIST } from './dom.js';
import { SETTING_VALUES } from './constants.js';

const { toolbarForm } = SETTING_VALUES;

/** How far under the logo the bar and the other forms start, and how far left of the logo's button the bar does (px): its first button is under the logo. */
const BAR_UNDER_PX = 5;
const UNDER_PX = 6;
const BESIDE_PX = 4;
/** The tiles' outline, which lies over the Workspaces bar's last line (px). */
const OUTLINE_PX = 1;

/** The buttons' list, which scrolls in a window too short for it, in a frame that holds its scrollbar. */
const list = document.createElement('div');
list.className = TOOLS_LIST.slice(1);
const frame = document.createElement('div');
frame.className = 'titlebar-tools';
frame.append(list);
overlayScrollbar(list);

/** What it opens as now. A broadcast and the tour keep it open for long, so they have the bar, which covers the least. */
export const formNow = () => (titleBarHeld(TITLEBAR_HOLD.broadcast) || titleBarHeld(TITLEBAR_HOLD.tour) ? toolbarForm.bar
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
    setTopHome(null);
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
 * Where a form goes (px), and the drawer's width: the sidebar's, inside its border, also while that is closed. The tiles
 * and the drawer hang from the logo as a menu from its button (css/toolbarform.css): the tiles start level with it.
 * @param {string} form
 * @param {{ left: number, bottom: number }} logo
 * @param {{ left: number, bottom: number, width: number }} head the Workspaces bar
 * @param {boolean} sidebarOpen
 * @returns {{ left: number, top: number, width?: number }}
 */
export function placeOf(form, logo, head, sidebarOpen) {
  const under = Math.round(logo.bottom) + UNDER_PX;
  const left = Math.round(logo.left);
  switch (form) {
    case toolbarForm.tiles: return { left, top: sidebarOpen ? Math.round(head.bottom) - OUTLINE_PX : under };
    case toolbarForm.drawer: return { left: Math.round(head.left), top: sidebarOpen ? Math.round(head.bottom) : under, width: Math.round(head.width) };
    case toolbarForm.panel: return { left: 0, top: 0 };
    default: return { left: Math.max(0, left - BESIDE_PX), top: Math.round(logo.bottom) + BAR_UNDER_PX };
  }
}
