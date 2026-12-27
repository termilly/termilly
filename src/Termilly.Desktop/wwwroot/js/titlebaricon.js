// @ts-check
// Toolbar style: Workspace icon (Settings › Appearance › Layout, while the title bar hides itself). Termilly's logo, the
// status bar's own (js/applogo.js), is first in the Workspaces bar, or on top of the icon rail while the sidebar is
// closed; the title bar opens from it (js/titlebarhover.js), as a bar under it or in another form (js/toolbarform.js), and
// the panel, which covers it, has one of its own in the same place. It shows only in that style (css/titlebarhover.css).
// Its colours are the user's pick (interface.workspaceLogo), which the app's other logos don't follow.

import { state, on, EVENTS } from './store.js';
import { SETTING_VALUES } from './constants.js';
import { APP_LOGO } from './applogo.js';
import { openToolbarMenu } from './toolbarmenu.js';
import { placeOf } from './toolbarform.js';
import { byId, find, SIDE_OPEN, SIDE_RAIL, TITLEBAR_ID } from './dom.js';

/** The logo's class, and while a terminal needs you: it stands for the hidden bar, as the line at the top edge does. */
const ICON_CLASS = 'titlebar-icon';
const NEEDS = 'needs';
/** Where the bar is, its width when it's given one, and where the logo is, for css/titlebarhover.css and toolbarform.css. */
const PLACE_VARS = Object.freeze({ left: '--bar-left', top: '--bar-top', width: '--bar-width', logoLeft: '--logo-left', logoTop: '--logo-top' });

/** @param {HTMLElement} place what it's first in @param {string} title */
function build(place, title) {
  const icon = document.createElement('button');
  icon.className = ICON_CLASS;
  icon.title = title;
  icon.innerHTML = APP_LOGO;
  // The keyboard stays in the terminal.
  icon.addEventListener('mousedown', e => e.preventDefault());
  icon.addEventListener('contextmenu', e => openToolbarMenu(e));
  place.prepend(icon);
  return icon;
}

/** The Workspaces bar, which the drawer comes from under. */
const head = find(document, `#sidebar ${SIDE_OPEN} > .side-head`);
const SHOW = 'Show the toolbar';
const icons = Object.freeze({
  open: build(head, SHOW), rail: build(find(document, `#sidebar ${SIDE_RAIL}`), SHOW), panel: build(byId(TITLEBAR_ID), 'Hide the toolbar'),
});
const all = Object.freeze(Object.values(icons));

/** Says on each, not on the page, which colours it has (css/titlebarhover.css). */
function colour() {
  for (const icon of all) icon.dataset.workspaceLogo = state.settings.interface.workspaceLogo ?? SETTING_VALUES.workspaceLogo.default;
}
colour();
on(EVENTS.settings, colour);

/** The one in sight in the sidebar. */
const shown = () => (state.sidebar.open ? icons.open : icons.rail);

/** @param {(byKeys: boolean) => void} fn called on a click; byKeys: Enter or Space, not the mouse */
export function onTitleBarIcon(fn) {
  for (const icon of all) icon.addEventListener('click', e => fn(e.detail === 0));
}

/** @param {Element} el */
export const inTitleBarIcon = el => all.some(icon => icon.contains(el));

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

/** Says whether the bar is open, and puts it where its form goes from the logo in sight. @param {boolean} open @param {string} form */
export function openUnderIcon(open, form) {
  for (const icon of all) icon.setAttribute('aria-expanded', String(open));
  if (!open) return;
  const box = shown().getBoundingClientRect();
  setPlace({ ...placeOf(form, box, head.getBoundingClientRect(), state.sidebar.open), logoLeft: Math.round(box.left), logoTop: Math.round(box.top) });
}

/** Leaves the bar its place in the other styles. */
export function leaveIcon() {
  for (const name of Object.values(PLACE_VARS)) document.body.style.removeProperty(name);
}
