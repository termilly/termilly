// @ts-check
// Toolbar style: Workspace icon (Settings › Appearance › Layout, while the title bar hides itself): Termilly's logo opens
// the title bar (js/titlebarhover.js), as a bar by it or in another form (js/toolbarform.js). That is the logo on the
// window's status bar (js/windowbar.js). While that bar is off, one is first in the Workspaces bar, or on top of the icon
// rail while the sidebar is closed, and the panel, which covers it, has one of its own in the same place; those show only
// then (css/titlebarhover.css).

import { state } from './store.js';
import { APP_LOGO, APP_NAME } from './applogo.js';
import { openToolbarMenu } from './toolbarmenu.js';
import { placeOf, placeOver, opensUp } from './toolbarform.js';
import { opensFromLogo, opensFromStatusBar } from './toolbarstyle.js';
import { byId, find, SIDE_OPEN, SIDE_RAIL, SIDEBAR_ID, TITLEBAR_ID, WINDOW_BAR_ID } from './dom.js';

/** The sidebar's logos' class, and while a terminal needs you: they stand for the hidden bar, as the line at the top edge does. */
const ICON_CLASS = 'titlebar-icon';
const NEEDS = 'needs';
/** The body's data-toolbar-from: what the title bar opens from, the window's top edge while a broadcast or the tour keeps it open. */
const FROM = Object.freeze({ statusBar: 'statusbar', sidebar: 'sidebar', top: 'top' });
/** Where the bar is, its width when it's given one, and where the logo is, for css/titlebarhover.css and toolbarform.css. */
const PLACE_VARS = Object.freeze({ left: '--bar-left', top: '--bar-top', bottom: '--bar-bottom', width: '--bar-width', logoLeft: '--logo-left', logoTop: '--logo-top' });

/** @param {string} className @param {string} title */
function build(className, title) {
  const icon = document.createElement('button');
  icon.className = className;
  icon.title = title;
  icon.innerHTML = APP_LOGO;
  // The keyboard stays in the terminal.
  icon.addEventListener('mousedown', e => { if (opensFromLogo()) e.preventDefault(); });
  icon.addEventListener('contextmenu', e => { if (opensFromLogo()) openToolbarMenu(e); });
  return icon;
}

/** @param {HTMLElement} place what it's first in @param {string} title */
function buildIn(place, title) {
  const icon = build(ICON_CLASS, title);
  place.prepend(icon);
  return icon;
}

/** The Workspaces bar, which the drawer comes from under. */
const head = find(document, `#sidebar ${SIDE_OPEN} > .side-head`);
const titlebar = byId(TITLEBAR_ID);
const SHOW = 'Show the toolbar';
const icons = Object.freeze({
  open: buildIn(head, SHOW), rail: buildIn(find(document, `#sidebar ${SIDE_RAIL}`), SHOW), panel: buildIn(titlebar, 'Hide the toolbar'),
});
/** The logo on the window's status bar, which js/windowbar.js puts there, with its menu in the other styles. */
export const statusBarLogo = build('sb-item sb-app', APP_NAME);
const all = Object.freeze([...Object.values(icons), statusBarLogo]);

/** The one in sight. */
const shown = () => (opensFromStatusBar() ? statusBarLogo : state.sidebar.open ? icons.open : icons.rail);

/** @param {(byKeys: boolean) => void} fn called on a click; byKeys: Enter or Space, not the mouse */
export function onTitleBarIcon(fn) {
  for (const icon of all) icon.addEventListener('click', e => { if (opensFromLogo()) fn(e.detail === 0); });
}

/** @param {Element} el */
export const inTitleBarIcon = el => all.some(icon => icon.contains(el));

export const focusTitleBarIcon = () => shown().focus();

/** @param {boolean} needed whether any terminal waits for the user. The status bar says how many itself. */
export function markTitleBarIcon(needed) {
  for (const icon of Object.values(icons)) icon.classList.toggle(NEEDS, needed);
}

/** @typedef {{ left?: number, top?: number, bottom?: number, width?: number, logoLeft?: number, logoTop?: number }} Place in pixels; what's left out is the stylesheet's own */
/** @param {Place} place */
function setPlace(place) {
  for (const [name, property] of /** @type {Array<[keyof typeof PLACE_VARS, string]>} */ (Object.entries(PLACE_VARS))) {
    const px = place[name];
    if (px === undefined) document.body.style.removeProperty(property);
    else document.body.style.setProperty(property, `${px}px`);
  }
}

/** Over the status bar's logo. @param {string} form */
function placeOverStatusBar(form) {
  const place = placeOver(form, statusBarLogo.getBoundingClientRect(), head.getBoundingClientRect(), {

    sidebar: state.sidebar.open ? sidebarBottom() : null,
    bar: byId(WINDOW_BAR_ID).getBoundingClientRect().top,
    window: globalThis.innerHeight,
  });
  setPlace(place);
  // It ends where it's put, so where it starts is by how high it is: what the search finds goes by that.
  setPlace({ ...place, top: titlebar.offsetTop });
}

/** The sidebar's bottom, inside its border. */
function sidebarBottom() {
  const sidebar = byId(SIDEBAR_ID);
  return sidebar.getBoundingClientRect().top + sidebar.clientTop + sidebar.clientHeight;
}

/** Says whether the bar is open, and puts it where its form goes from the logo in sight. @param {boolean} open @param {string} form */
export function openUnderIcon(open, form) {
  document.body.dataset.toolbarFrom = !opensFromStatusBar() ? FROM.sidebar : opensUp() ? FROM.statusBar : FROM.top;
  for (const icon of all) icon.setAttribute('aria-expanded', String(open));
  if (!open) return;
  if (opensUp()) return placeOverStatusBar(form);
  // The stylesheet's own place, at the top.
  if (opensFromStatusBar()) return setPlace({});
  const box = shown().getBoundingClientRect();
  setPlace({ ...placeOf(form, box, head.getBoundingClientRect(), state.sidebar.open), logoLeft: Math.round(box.left), logoTop: Math.round(box.top) });
}

/** Leaves the bar its place in the other styles. */
export function leaveIcon() {
  delete document.body.dataset.toolbarFrom;
  statusBarLogo.removeAttribute('aria-expanded');
  setPlace({});
}
