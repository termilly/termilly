// @ts-check
// The menus' own window (MenuWindow, Windows): a menu taller than the window it opens in goes there, and may then run
// past that window's edges, as far as the screen does. The window covers the screen, cut to its menus (the host cuts it
// to the places sent here). It's made the first time a menu needs it. js/popups.js places the menus and closes them.

import { PAGE } from './protocol.js';
import { send, request, platform, PLATFORM } from './host.js';
import { DETACHED_WINDOW } from './constants.js';
import { styleWindow, installIn, copyLook, openDocuments, POPUP } from './windows.js';

/** A screen as a page sees it: where it starts from the page's top left corner, and its size. @typedef {import('./protocol.js').ScreenRoom} ScreenRoom */
/** @typedef {import('./protocol.js').MenuArea} MenuArea */

/** The body's class in the menus' window (windows.css). */
const BODY = 'menus-window';
/** What of the main page's look is for whole windows (their pictures, see-through parts): a menu here is solid. */
const WINDOW_LOOK = ['data-backdrop', 'data-window-backdrop', 'data-see-through', 'data-clear-terminals', 'data-theme-gradient'];
/** How long a menu's pick waits for its window to have the keys again, if it doesn't say so (ms). */
const KEYS_BACK_MS = 300;

/** Windows may give a window the keys twice in a row, some 20 ms apart, and take them between: who has them is asked after this (ms). */
const SETTLE_MS = 60;

/** @type {Window | null} */
let menus = null;
/** Resolves once the window's page has its styles. @type {Promise<unknown>} */
let styled = Promise.resolve();
/** The document whose menu is there now, or was last. */
let from = document;
/** Menus on their way there. */
let coming = 0;
/** What the host was last told to show. */
let shape = '';
/** Closes the menus there: the user went to another program, or pressed Alt+F4. */
let close = () => {};

/** What closes the menus in this window when the user leaves it (js/popups.js). @param {() => void} run */
export const whenLeft = run => { close = run; };

/** Whether an element is in the menus' window. @param {Element} el */
export const inMenuWindow = el => !!menus && el.ownerDocument === menus.document;

/** Whether this system has such a window. */
export const hasMenuWindow = () => platform === PLATFORM.windows;

/**
 * Moves a menu to the menus' window. Resolves with the screen's room once it's there, or null where it stays: the
 * window couldn't be made, or the menu isn't wanted any more.
 * @param {HTMLElement} menu
 * @param {() => boolean} isWanted
 * @returns {Promise<ScreenRoom | null>}
 */
export async function moveToMenuWindow(menu, isWanted) {
  const doc = menu.ownerDocument;
  coming++;
  try {
    const win = openWindow();
    if (!win) return null;
    await styled;
    if (!isWanted()) return null;
    const { room } = await request(PAGE.menuRoom, { over: doc === document ? null : doc.defaultView?.name });
    if (!room || !isWanted()) return null;
    // The user went to another program meanwhile: nothing opens over it.
    if (!inUse()) {
      close();
      return null;
    }
    from = doc;
    shape = '';
    lookAsMain(win);
    win.document.body.append(menu);
    return room;
  } finally {
    coming--;
    leaveIfEmpty();
  }
}

/** Whether the user is in one of Termilly's other windows. */
const inUse = () => openDocuments().some(doc => doc.hasFocus());

/** The window, made now if there's none. */
function openWindow() {
  if (menus && !menus.closed) return menus;
  menus = window.open('', DETACHED_WINDOW.menus, POPUP);
  if (menus) styled = build(menus);
  return menus;
}

/** @param {Window} win */
async function build(win) {
  const doc = win.document;
  doc.addEventListener('contextmenu', e => e.preventDefault());
  Object.assign(win, { termillyClose: () => close() }); // Alt+F4 (the host runs it)
  await styleWindow(win, BODY);
  installIn(doc);
  const cut = () => cutSoon(win);
  new MutationObserver(cut).observe(doc.body, { childList: true, subtree: true, attributes: true });
  win.addEventListener('blur', () => setTimeout(() => {
    // Into another of Termilly's windows: a press there closes them itself (js/popups.js), and knows their button.
    if (!win.document.hasFocus() && !inUse()) close();
  }, SETTLE_MS));
}

/** @param {Window} win */
function lookAsMain(win) {
  const root = win.document.documentElement;
  copyLook(root);
  for (const name of WINDOW_LOOK) root.removeAttribute(name);
}

/** The host shows the menus as they are once they're drawn: two frames on. @param {Window} win */
function cutSoon(win) {
  win.requestAnimationFrame(() => win.requestAnimationFrame(() => {
    const areas = [...win.document.body.children].flatMap(el => areaOf(win, el));
    const now = JSON.stringify(areas);
    if (!areas.length || now === shape) return;
    shape = now;
    send(PAGE.menuShape, { areas });
  }));
}

/**
 * Where an element shows, if it does.
 * @param {Window} win
 * @param {Element} el
 * @returns {MenuArea[]}
 */
function areaOf(win, el) {
  const { left, top, width, height } = el.getBoundingClientRect();
  const { visibility, borderTopLeftRadius } = win.getComputedStyle(el);
  if (!width || !height || visibility === 'hidden') return [];
  return [{ x: left, y: top, w: width, h: height, radius: parseFloat(borderTopLeftRadius) || 0 }];
}

/** With no menu left there and none coming, the window goes out of sight. */
function leaveIfEmpty() {
  if (coming || !menus || menus.closed || menus.document.querySelector('.popover')) return;
  shape = '';
  send(PAGE.menuHide, {});
}

/**
 * Call as menus close: the window goes with its last one. What a menu's row does then waits for this to resolve, as a
 * window without the keys can't use the clipboard or start a rename. Null when there's nothing to wait for.
 * @returns {Promise<void> | null}
 */
export function menusClosed() {
  if (!menus || !shape) return null;
  const hadKeys = menus.document.hasFocus();
  leaveIfEmpty();
  const win = from.defaultView;
  if (shape || !hadKeys || !win) return null;
  return new Promise(resolve => {
    win.addEventListener('focus', () => setTimeout(resolve, SETTLE_MS), { once: true });
    setTimeout(resolve, KEYS_BACK_MS);
  });
}
