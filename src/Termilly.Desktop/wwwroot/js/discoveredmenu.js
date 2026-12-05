// @ts-check
// Discovered's list, from its Quick bar button (js/quickbar.js): a find box with the keyboard in it, the pinned places,
// then every other place under a heading for its kind (SSH hosts, WSL...), each place once, then Add a computer. The
// find box and Add a computer stay put; Pinned and the rest scroll each on their own, so a long list of either never
// pushes the other out of a short window. A click opens a terminal on the place in the workspace you're in; the pin at
// a row's end pins or unpins it; a right-click offers the rest (js/discovered.js placeMenu).

import { on, EVENTS } from './store.js';
import { openPopover, closePopover, isOpen, placeAgain, showMenu } from './popups.js';
import { escapeHtml, badgeHtml, cssColor, ICONS } from './ui.js';
import { fuzzyMatch, highlightPositions } from './fuzzy.js';
import { find, field, targetOf } from './dom.js';
import { cursorAfterKey, markRow } from './listcursor.js';
import { places, isPinned, togglePin, sessionsOf, environmentOfPlace, openOn, placeMenu, PLACE_KINDS, PIN_ICON, DISCOVERED } from './discovered.js';

/** @typedef {import('./popups.js').Anchor} Anchor */

const ROW = '.dc-row';
const SELECTED = 'sel';
/** A row's pin, and Add a computer (data-dc). */
const ACT = Object.freeze({ pin: 'pin', add: 'add' });
/** The keys that open a row's right-click menu from the keyboard. */
const MENU_KEY = 'ContextMenu';
/** A place's right-click menu, over the list. */
const PLACE_MENU = 'dc-place-menu';

const pop = document.createElement('section');
pop.className = 'popover dc-pop';
pop.hidden = true;
pop.setAttribute('aria-label', DISCOVERED);
pop.innerHTML = `
  <div class="bp-search">${ICONS.search}<input type="text" spellcheck="false" autocomplete="off" placeholder="Find a place" aria-label="Find a place"></div>
  <div class="dc-head dc-pinned-head">Pinned<span class="dc-count"></span></div>
  <div class="dc-list dc-pinned" role="listbox" aria-label="Pinned"></div>
  <div class="dc-list dc-rest" role="listbox" aria-label="Places"></div>
  <div class="menu-separator"></div>
  <button class="menu-row" data-dc="${ACT.add}"><span class="menu-icon">${ICONS.plus}</span><span class="menu-label">Add a computer</span><span class="menu-hint"></span></button>`;

const input = field(pop, 'input');
const pinnedHead = find(pop, '.dc-pinned-head');
const pinnedList = find(pop, '.dc-pinned');
const restList = find(pop, '.dc-rest');

/**
 * The places shown, flat in their order (pinned, then the rest), the row picked (its index, and its place's id, so a
 * list that changes under it keeps the same place picked), and what Add a computer does.
 * @type {{ shown: SessionProfile[], cursor: number, pickedId: string, addComputer: () => void }}
 */
const list = { shown: [], cursor: 0, pickedId: '', addComputer: () => {} };

/** @param {string} text @param {string} q */
function marked(text, q) {
  const m = q ? fuzzyMatch(q, text) : null;
  return m ? highlightPositions(text, m.positions, escapeHtml) : escapeHtml(text);
}

/** @param {SessionProfile} p @param {string} q */
function rowHtml(p, q) {
  const i = list.shown.indexOf(p);
  const env = environmentOfPlace(p);
  const open = sessionsOf(p.id).length;
  const pinned = isPinned(p.id);
  const tip = `${p.name}${p.description ? `\n${p.description}` : ''}\nClick to open a terminal on it here. Right-click for more`;
  return `<div class="menu-row dc-row${i === list.cursor ? ` ${SELECTED}` : ''}" data-i="${i}" role="option" title="${escapeHtml(tip)}">
    <span class="menu-icon">${badgeHtml(p)}</span><span class="menu-label">${marked(p.name, q)}</span>
    <span class="menu-hint">${env ? `<span class="rm-env" style="--env:${cssColor(env.color)}">${escapeHtml(env.label.toLowerCase())}</span>` : ''}${open
      ? `<span class="menu-current">${open} open</span>` : ''}<span class="dc-pin${pinned ? ' on' : ''}" data-dc="${ACT.pin}" role="button" title="${pinned ? 'Unpin' : 'Pin to the top'}">${PIN_ICON}</span></span>
  </div>`;
}

/** @param {SessionProfile} p @param {string} q */
const matches = (p, q) => !q || !!fuzzyMatch(q, `${p.name} ${p.description ?? ''}`);

/** The rest, under a heading for each kind, each with its count. @param {SessionProfile[]} rest @param {string} q */
const kindsHtml = (rest, q) => PLACE_KINDS
  .map(([source, label]) => /** @type {[string, SessionProfile[]]} */ ([label, rest.filter(p => p.source === source)]))
  .filter(([, group]) => group.length)
  .map(([label, group]) => `<div class="dc-head dc-kind">${escapeHtml(label)}<span class="dc-count">${group.length}</span></div>${group.map(p => rowHtml(p, q)).join('')}`)
  .join('');

/** The rest in the order drawn: by kind, then by name. @param {SessionProfile[]} rest */
const inKindOrder = rest => PLACE_KINDS.flatMap(([source]) => rest.filter(p => p.source === source));

function render() {
  if (!isOpen(pop)) return;
  const q = input.value.trim();
  const all = places().filter(p => matches(p, q));
  const pinned = all.filter(p => isPinned(p.id));
  const rest = all.filter(p => !isPinned(p.id));
  list.shown = [...pinned, ...inKindOrder(rest)];
  const kept = list.shown.findIndex(p => p.id === list.pickedId);
  list.cursor = kept >= 0 ? kept : Math.min(list.cursor, Math.max(0, list.shown.length - 1));
  list.pickedId = list.shown[list.cursor]?.id ?? '';
  pinnedHead.hidden = pinnedList.hidden = !pinned.length;
  find(pinnedHead, '.dc-count').textContent = String(pinned.length);
  pinnedList.innerHTML = pinned.map(p => rowHtml(p, q)).join('');
  restList.innerHTML = kindsHtml(rest, q) || (pinned.length ? '' : `<div class="dc-empty">${q ? 'Nothing matches.' : 'Nothing found yet.'}</div>`);
  placeAgain(pop);
}

/**
 * Shows the list over its button. Add a computer is passed in, as it pairs another Termilly (js/remotepc.js).
 * @param {HTMLElement} anchor
 * @param {{ side: 'above' | 'below' | 'right', addComputer: () => void }} options
 */
export function openDiscovered(anchor, { side, addComputer }) {
  if (isOpen(pop)) return closePopover(pop);
  list.addComputer = addComputer;
  list.cursor = 0;
  list.pickedId = '';
  input.value = '';
  openPopover(pop, anchor, { side, dynamic: true });
  render();
  input.focus();
}

/** Opens a terminal on the place at `i`, here, and closes the list. @param {number} i */
function openAt(i) {
  const p = list.shown[i];
  if (!p) return;
  closePopover(pop);
  openOn(p);
}

/** A place's right-click menu, over the list. @param {number} i @param {Anchor} at */
function menuAt(i, at) {
  const p = list.shown[i];
  if (!p) return;
  for (const open of document.querySelectorAll(`.${PLACE_MENU}`)) closePopover(/** @type {HTMLElement} */ (open));
  showMenu(placeMenu(p, () => closePopover(pop)), at, { nested: true, className: PLACE_MENU, onClose: () => { if (isOpen(pop)) input.focus(); } });
}

/** @param {number} i */
function pick(i) {
  list.cursor = i;
  list.pickedId = list.shown[i]?.id ?? '';
  markRow(/** @type {NodeListOf<HTMLElement>} */ (pop.querySelectorAll(ROW)), i, SELECTED);
}

input.addEventListener('input', () => {
  list.cursor = 0;
  list.pickedId = '';
  render();
});

input.addEventListener('keydown', e => {
  const next = cursorAfterKey(list.cursor, list.shown.length, e.key);
  if (next !== null) {
    e.preventDefault();
    pick(next);
  } else if (e.key === 'Enter') {
    e.preventDefault();
    openAt(list.cursor);
  } else if (e.key === MENU_KEY || (e.shiftKey && e.key === 'F10')) {
    e.preventDefault();
    const row = pop.querySelector(`${ROW}.${SELECTED}`);
    if (row) menuAt(list.cursor, row);
  }
});

// The find box keeps the keyboard.
pop.addEventListener('mousedown', e => {
  if (targetOf(e).closest(`${ROW}, button`)) e.preventDefault();
});

pop.addEventListener('click', e => {
  const act = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-dc]'))?.dataset.dc;
  if (act === ACT.add) {
    closePopover(pop);
    return list.addComputer();
  }
  const row = /** @type {HTMLElement | null} */ (targetOf(e).closest(ROW));
  if (!row) return;
  const i = Number(row.dataset.i);
  if (act === ACT.pin) return togglePin(list.shown[i].id);
  openAt(i);
});

pop.addEventListener('contextmenu', e => {
  const row = /** @type {HTMLElement | null} */ (targetOf(e).closest(ROW));
  e.preventDefault();
  if (row) menuAt(Number(row.dataset.i), { x: e.clientX, y: e.clientY });
});

pop.addEventListener('mousemove', e => {
  const row = /** @type {HTMLElement | null} */ (targetOf(e).closest(ROW));
  if (row && Number(row.dataset.i) !== list.cursor) pick(Number(row.dataset.i));
});

// A pin, a place found or gone, a terminal opened or closed on one: the open list shows it at once.
for (const event of [EVENTS.settings, EVENTS.profiles, EVENTS.tab, EVENTS.workspaces]) on(event, render);
globalThis.addEventListener('resize', () => { if (isOpen(pop)) placeAgain(pop); });
