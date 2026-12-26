// @ts-check
// Toolbar style: Workspace icon (Settings › Appearance › Layout, while the title bar hides itself). Termilly's logo, the
// status bar's own (js/applogo.js), is first in the Workspaces bar, or on top of the icon rail while the sidebar is
// closed; the title bar opens under it (js/titlebarhover.js). It shows only in that style (css/titlebarhover.css).

import { state } from './store.js';
import { APP_LOGO } from './applogo.js';
import { openToolbarMenu } from './toolbarmenu.js';
import { find, SIDE_OPEN, SIDE_RAIL } from './dom.js';

/** The logo's class, and while a terminal needs you: it stands for the hidden bar, as the line at the top edge does. */
const ICON_CLASS = 'titlebar-icon';
const NEEDS = 'needs';
/** How far under the logo the bar starts, and how far left of the logo's button (px): its first button is under the logo. */
const UNDER_PX = 5;
const BESIDE_PX = 4;
/** Where the bar is, for css/titlebarhover.css. */
const LEFT_VAR = '--bar-left';
const TOP_VAR = '--bar-top';

/** @param {string} form the sidebar's form it's first in @param {string} place */
function build(form, place) {
  const icon = document.createElement('button');
  icon.className = ICON_CLASS;
  icon.title = 'Show the toolbar';
  icon.innerHTML = APP_LOGO;
  // The keyboard stays in the terminal.
  icon.addEventListener('mousedown', e => e.preventDefault());
  icon.addEventListener('contextmenu', e => openToolbarMenu(e));
  find(document, `#sidebar ${form}${place}`).prepend(icon);
  return icon;
}

const icons = Object.freeze({ open: build(SIDE_OPEN, ' > .side-head'), rail: build(SIDE_RAIL, '') });
const both = Object.freeze(Object.values(icons));

/** The one in sight. */
const shown = () => (state.sidebar.open ? icons.open : icons.rail);

/** @param {(byKeys: boolean) => void} fn called on a click; byKeys: Enter or Space, not the mouse */
export function onTitleBarIcon(fn) {
  for (const icon of both) icon.addEventListener('click', e => fn(e.detail === 0));
}

/** @param {Element} el */
export const inTitleBarIcon = el => both.some(icon => icon.contains(el));

export const focusTitleBarIcon = () => shown().focus();

/** @param {boolean} needed whether any terminal waits for the user */
export function markTitleBarIcon(needed) {
  for (const icon of both) icon.classList.toggle(NEEDS, needed);
}

/** Says whether the bar is open, and puts it under the logo in sight. @param {boolean} open */
export function openUnderIcon(open) {
  for (const icon of both) icon.setAttribute('aria-expanded', String(open));
  if (!open) return;
  const box = shown().getBoundingClientRect();
  document.body.style.setProperty(LEFT_VAR, `${Math.round(box.left) - BESIDE_PX}px`);
  document.body.style.setProperty(TOP_VAR, `${Math.round(box.bottom) + UNDER_PX}px`);
}

/** Leaves the bar its place in the other styles. */
export function leaveIcon() {
  for (const name of [LEFT_VAR, TOP_VAR]) document.body.style.removeProperty(name);
}
