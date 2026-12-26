// @ts-check
// The search's one text field (js/palette.js reads it). In Normal it is the title bar's search box, and what it finds
// opens right under the bar; in Minimal, which has no search box, and over another window (it would be under that
// window's shade), it is in the search window's own top row.

import { byId, find, SEARCH_BOX_ID } from './dom.js';
import { SETTING_VALUES } from './constants.js';
import { holdTitleBar, TITLEBAR_HOLD } from './titlebarhold.js';

/** What the box says while no search is open. */
const AT_REST = 'Search everything';
/** The search window's class while its field is the title bar's box, and the body's while such a search is open. */
const UNDER_BAR = 'under-bar';
const SEARCHING = 'searching-in-bar';
/** Another window over the page: the search opens over it, field and all. */
const OTHER_WINDOW = '.modal-layer:not([hidden]):not(#palette-layer)';

/** The search window's layer over the page. */
export const searchLayer = byId('palette-layer');
const layer = searchLayer;
export const searchBox = byId(SEARCH_BOX_ID);
export const searchField = /** @type {HTMLInputElement} */ (byId('pal-input'));
const row = find(layer, '.pal-input');
/** The line running along the field's bottom edge while a search waits for a pause in typing, or runs. */
export const searchingLine = Object.assign(document.createElement('span'), { className: 'pal-searching', hidden: true });

/** What darkens the page behind a search in the title bar, under the bar (css/titlebarhover.css); a press on it closes it. */
export const searchShade = Object.assign(document.createElement('div'), { className: 'search-shade' });
document.body.append(searchShade);

const isNormal = () => document.body.dataset.layout !== SETTING_VALUES.layout.minimal;

/** @param {boolean} inBar */
function placeIn(inBar) {
  const home = inBar ? searchBox : row;
  if (searchField.parentElement !== home || !searchingLine.isConnected) home.append(searchField, searchingLine);
  layer.classList.toggle(UNDER_BAR, inBar);
}

/** The field where a search that opens now has it; in the title bar, the bar stays on screen. */
export function openSearchField() {
  const inBar = isNormal() && !document.querySelectorAll(OTHER_WINDOW).length;
  placeIn(inBar);
  document.body.classList.toggle(SEARCHING, inBar);
  holdTitleBar(TITLEBAR_HOLD.search, inBar);
}

/** The field empty and back in its place, once no search is open (js/minimal.js calls it for a new layout too). */
export function restSearchField() {
  if (!layer.hidden) return;
  searchField.blur();
  searchField.value = '';
  searchField.placeholder = AT_REST;
  placeIn(isNormal());
  document.body.classList.remove(SEARCHING);
  holdTitleBar(TITLEBAR_HOLD.search, false);
}

/** Whether the open search's field is the title bar's box. */
export const searchesInBar = () => document.body.classList.contains(SEARCHING);
