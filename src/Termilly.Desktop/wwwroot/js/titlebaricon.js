// @ts-check
// Toolbar style: Workspace icon (Settings › Appearance › Layout, while the title bar hides itself). Termilly's logo, the
// status bar's own (js/applogo.js), is first in the Workspaces bar, or on top of the icon rail while the sidebar is
// closed; the title bar opens from it (js/titlebarhover.js), as a bar under it or in another form (js/toolbarform.js). Over
// an open form there is one more in the same place, which stays put while the form moves and is the tab the tiles and the
// drawer hang from (css/toolbarform.css). It shows only in that style (css/titlebarhover.css).
// Its colours are the user's pick (interface.workspaceLogo), which the app's other logos don't follow.

import { state, on, EVENTS } from './store.js';
import { SETTING_VALUES } from './constants.js';
import { APP_LOGO } from './applogo.js';
import { openToolbarMenu } from './toolbarmenu.js';
import { placeOf } from './toolbarform.js';
import { isSidebarAway, corner } from './agenticaway.js';
import { byId, find, SIDE_OPEN, SIDE_RAIL, TITLEBAR_ID } from './dom.js';

/** The logo's class, and while a terminal needs you: it stands for the hidden bar, as the line at the top edge does. */
const ICON_CLASS = 'titlebar-icon';
const FORM_LOGO = 'form-logo';
const NEEDS = 'needs';
/** The drawer's width where the sidebar, never resized, can't say one. */
const DRAWER_PX = 236;
/** Where the bar is, its width when it's given one, and where the logo is, for css/titlebarhover.css and toolbarform.css. */
const PLACE_VARS = Object.freeze({ left: '--bar-left', top: '--bar-top', width: '--bar-width', logoLeft: '--logo-left', logoTop: '--logo-top' });

/** @param {string} title */
function build(title) {
  const icon = document.createElement('button');
  icon.className = ICON_CLASS;
  icon.title = title;
  icon.innerHTML = APP_LOGO;
  // The keyboard stays in the terminal.
  icon.addEventListener('mousedown', e => e.preventDefault());
  icon.addEventListener('contextmenu', e => openToolbarMenu(e));
  return icon;
}

/** @param {HTMLElement} place */
function buildFirstIn(place) {
  const icon = build('Show the toolbar');
  place.prepend(icon);
  return icon;
}

/** Right after the title bar, so it lies on it with the same z-index. */
function buildOverForm() {
  const icon = build('Hide the toolbar');
  icon.className = `${ICON_CLASS} ${FORM_LOGO}`;
  byId(TITLEBAR_ID).after(icon);
  return icon;
}

/** The Workspaces bar, which the drawer comes from under. */
const head = find(document, `#sidebar ${SIDE_OPEN} > .side-head`);
const icons = Object.freeze({ open: buildFirstIn(head), rail: buildFirstIn(find(document, `#sidebar ${SIDE_RAIL}`)), corner: buildFirstIn(corner), form: buildOverForm() });
const all = Object.freeze(Object.values(icons));

/** Says on each, not on the page, which colours it has (css/titlebarhover.css). */
function colour() {
  for (const icon of all) icon.dataset.workspaceLogo = state.settings.interface.workspaceLogo ?? SETTING_VALUES.workspaceLogo.default;
}
colour();
on(EVENTS.settings, colour);

/** The one in sight: in the sidebar, or in the window's corner while that's away. */
const shown = () => (isSidebarAway() ? icons.corner : state.sidebar.open ? icons.open : icons.rail);

/** @param {(byKeys: boolean) => void} fn called on a click; byKeys: Enter or Space, not the mouse */
export function onTitleBarIcon(fn) {
  for (const icon of all) icon.addEventListener('click', e => fn(e.detail === 0));
}

/** @param {Element} el */
export const inTitleBarIcon = el => all.some(icon => icon.contains(el));

/** The one over an open form: the pointer or the focus on it is as good as in the form. */
export const formIcon = icons.form;

export const focusTitleBarIcon = () => shown().focus();

/** @param {boolean} needed whether any terminal waits for the user */
export function markTitleBarIcon(needed) {
  for (const icon of all) icon.classList.toggle(NEEDS, needed);
}

/** @param {{ left: number, top: number, width?: number, logoLeft: number, logoTop: number }} place in pixels; no width is the form's own */
function setPlace(place) {
  for (const [name, property] of /** @type {Array<[keyof typeof PLACE_VARS, string]>} */ (Object.entries(PLACE_VARS))) {
    const px = place[name];
    if (px === undefined) document.body.style.removeProperty(property);
    else document.body.style.setProperty(property, `${px}px`);
  }
}

/** Takes the other logos out of Tab's way while the one over a form hides them, or puts them back. They can still be given the focus. @param {boolean} hidden */
function skipByTab(hidden) {
  for (const icon of [icons.open, icons.rail, icons.corner]) icon.tabIndex = hidden ? -1 : 0;
}

/** Says whether the bar is open, and puts it where its form goes from the logo in sight. @param {boolean} open @param {string} form */
export function openUnderIcon(open, form) {
  for (const icon of all) icon.setAttribute('aria-expanded', String(open));
  skipByTab(open && form !== SETTING_VALUES.toolbarForm.bar);
  if (!open) return;
  const box = shown().getBoundingClientRect(), away = isSidebarAway();
  // With no Workspaces bar the drawer comes from under the logo, as wide as the sidebar is.
  const bar = away ? { left: box.left, bottom: box.bottom, width: state.sidebar.width ?? DRAWER_PX } : head.getBoundingClientRect();
  setPlace({ ...placeOf(form, box, bar, state.sidebar.open && !away), logoLeft: Math.round(box.left), logoTop: Math.round(box.top) });
}

/** Leaves the bar its place in the other styles. */
export function leaveIcon() {
  skipByTab(false);
  for (const name of Object.values(PLACE_VARS)) document.body.style.removeProperty(name);
}
