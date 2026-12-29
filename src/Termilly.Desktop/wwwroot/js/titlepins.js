// @ts-check
// Menu entries pinned to a title bar. A terminal's and To do's title bars show only the name, whose click opens the
// menu, and Close; any entry of that menu with an id can be pinned (the pin at its row's end, or a right-click on it) and
// then has a button on the bar. A pin counts for every terminal, and shows where the menu has the entry.

import { state, persist, emit, EVENTS } from './store.js';
import { ICONS, escapeHtml } from './ui.js';
import { SEPARATOR, showMenu, closeAll, closeAnchoredIn } from './popups.js';
import { setHtmlIfChanged, targetOf } from './dom.js';

/** @typedef {import('./popups.js').MenuEntry} MenuEntry */
/** @typedef {import('./popups.js').MenuItem} MenuItem */

/** What takes pins, each with its own (state.paneBar.pins): the title bars, and the sidebar's terminal rows (js/rowpins.js). */
export const PIN_PLACE = Object.freeze({ terminal: /** @type {'terminal'} */ ('terminal'), todo: /** @type {'todo'} */ ('todo'), row: /** @type {'row'} */ ('row') });
/** @typedef {typeof PIN_PLACE[keyof typeof PIN_PLACE]} PinPlace */

/** The id of the entry that opens a terminal or To do in a window of its own. */
export const DETACH_ENTRY = 'detach';

/** Where a title bar's pinned buttons are, before its Close. */
export const PINS = '.pane-pins';
export const PINS_HTML = '<span class="pane-pins"></span>';
/** A title bar's button that opens its menu: the arrow after the name. */
export const MENU_BUTTON = '.menu-btn';
export const menuButtonHtml = (/** @type {string} */ title) => `<button class="pane-btn menu-btn" title="${title}" aria-label="${title}" aria-haspopup="menu">${ICONS.caret}</button>`;

const PIN_LABEL = 'Pin to the title bar';
const UNPIN_LABEL = 'Unpin from the title bar';
/** The class an element has while the popover it opened shows (js/popups.js). */
const OPEN = 'open';
/** How far a press may move and still be a click on the name, not a drag of the title bar (px). */
const CLICK_SLOP = 5;

/** The buttons of entries that show no icon in their menu. @type {Readonly<Record<string, string>>} */
const BUTTON_ICONS = Object.freeze({
  cleanUpWorktree: ICONS.trash, afterReconnecting: ICONS.reset, remoteSetup: ICONS.remote, sendLastOutput: ICONS.send,
  scriptsAndAgents: ICONS.agents, serialBreak: ICONS.stop, serialHex: ICONS.hash, serialEnter: ICONS.terminal,
  lineTimes: ICONS.clock, lineNumbers: ICONS.hash, titleBar: ICONS.titleBar, startOver: ICONS.reset,
  followSources: ICONS.link, alwaysNotify: ICONS.bell, implementWith: ICONS.agents, allowAll: ICONS.unlock,
});

/** What's pinned to a place, in the order it was pinned. @param {PinPlace} place @returns {string[]} */
export const pinsOf = place => state.paneBar.pins?.[place] ?? [];

/**
 * Pins an entry, or takes it off again, everywhere of that kind.
 * @param {PinPlace} place
 * @param {string} id
 */
export function togglePin(place, id) {
  const now = pinsOf(place);
  const next = now.includes(id) ? now.filter(pin => pin !== id) : [...now, id];
  state.paneBar = { ...state.paneBar, pins: { ...state.paneBar.pins, [place]: next } };
  persist();
  emit(EVENTS.titlePins);
}

/** @param {MenuEntry} entry @returns {entry is MenuItem & { id: string }} */
const isPinnable = entry => entry !== SEPARATOR && !!entry.id;

/**
 * A menu's entries, those with an id offering their pin.
 * @param {PinPlace} place
 * @param {MenuEntry[]} entries
 * @returns {MenuEntry[]}
 */
export const withPins = (place, entries) => entries.map(entry => {
  if (!isPinnable(entry)) return entry;
  const isOn = () => pinsOf(place).includes(entry.id);
  return { ...entry, pin: { icon: ICONS.pin, isOn, label: () => (isOn() ? UNPIN_LABEL : PIN_LABEL), toggle: () => togglePin(place, entry.id) } };
});

/** @param {MenuItem & { id: string }} item */
function pinButtonHtml(item) {
  const label = escapeHtml(item.label);
  const pressed = item.checked === undefined ? '' : ` aria-pressed="${item.checked}"`;
  return `<button class="pane-btn" data-pin="${escapeHtml(item.id)}" title="${label}" aria-label="${label}"${pressed}${item.submenu ? ' aria-haspopup="menu"' : ''}>${item.icon ?? BUTTON_ICONS[item.id] ?? ICONS.pin}</button>`;
}

/**
 * Draws a title bar's pinned buttons: those its menu has now. With nothing pinned the menu isn't even asked.
 * @param {PinPlace} place
 * @param {HTMLElement} pins
 * @param {() => MenuEntry[]} entriesNow
 */
export function drawPins(place, pins, entriesNow) {
  const ids = pinsOf(place);
  const items = ids.length ? entriesNow().filter(isPinnable) : [];
  drawButtons(pins, ids.map(id => items.find(item => item.id === id)).filter(item => !!item));
}

/**
 * Draws these entries as a title bar's buttons, pinned or not: a team member's bar has its view, and no menu to pin from.
 * @param {HTMLElement} pins
 * @param {MenuEntry[]} entries
 */
export function drawButtons(pins, entries) {
  const html = entries.filter(isPinnable).map(pinButtonHtml).join('');
  if ((pins.dataset.html ?? '') === html) return;
  closeAnchoredIn(pins);
  setHtmlIfChanged(pins, html);
}

/** The pinned button an event is on, if any. @param {Event} e */
const pinButtonAt = e => /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-pin]'));

/**
 * The menu of a pinned button, instead of its title bar's.
 * @param {PinPlace} place
 * @param {MouseEvent} e
 */
function offerUnpin(place, e) {
  const id = pinButtonAt(e)?.dataset.pin;
  if (!id) return;
  e.preventDefault();
  e.stopPropagation();
  showMenu([{ label: UNPIN_LABEL, icon: ICONS.pin, action: () => togglePin(place, id) }], { x: e.clientX, y: e.clientY });
}

/**
 * Makes a title bar's pinned buttons do what their entries do; a second click closes what the first opened.
 * A right-click on one (or the context menu key) offers to unpin it.
 * @param {HTMLElement} pins
 * @param {PinPlace | null} place null where the buttons aren't pins: a team member's bar
 * @param {() => MenuEntry[]} entriesNow
 */
export function wirePins(pins, place, entriesNow) {
  if (place) pins.addEventListener('contextmenu', e => offerUnpin(place, e));
  pins.addEventListener('click', e => {
    const button = pinButtonAt(e);
    if (!button) return;
    if (button.classList.contains(OPEN)) return closeAll();
    const item = entriesNow().filter(isPinnable).find(entry => entry.id === button.dataset.pin);
    if (item?.submenu) showMenu(item.submenu(), button);
    else item?.action?.(button);
  });
}

/**
 * Opens a title bar's menu at a click on its name or the arrow after it; another click closes it. A press that dragged
 * the bar opens nothing, and a second click in a row is left to the double click (rename).
 * @param {HTMLElement} bar
 * @param {string} title the name and its arrow, which the menu opens under
 * @param {(title: HTMLElement) => void} open
 */
export function wireTitleMenu(bar, title, open) {
  let from = { x: 0, y: 0 };
  bar.addEventListener('pointerdown', e => { from = { x: e.clientX, y: e.clientY }; }, true);
  bar.addEventListener('click', e => {
    const button = /** @type {HTMLElement | null} */ (targetOf(e).closest(MENU_BUTTON));
    if (!button && !isClickOnName(bar, title, e, from)) return;
    const el = /** @type {HTMLElement} */ (bar.querySelector(title));
    if (el.classList.contains(OPEN)) closeAll();
    else open(el);
  });
}

/**
 * Where the pointer is, not what the click says: a title bar holds the pointer for its drag, so clicks land on the bar.
 * @param {HTMLElement} bar
 * @param {string} title
 * @param {MouseEvent} e
 * @param {{ x: number, y: number }} from where the press began
 */
function isClickOnName(bar, title, e, from) {
  if (e.detail > 1 || Math.hypot(e.clientX - from.x, e.clientY - from.y) >= CLICK_SLOP) return false;
  const at = bar.ownerDocument.elementFromPoint(e.clientX, e.clientY);
  return !!at && bar.contains(at) && !!at.closest(title) && !at.closest('button, input');
}
