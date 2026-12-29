// @ts-check
// Git, To do and Notepad pinned to the sidebar's terminal rows: buttons that show under the pointer (css/sidebar.css).
// Picked in a row's menu for every terminal, and taken off there: they stand mid-row, so a right-click on one is the row's
// as anywhere on it. The title bars have pins of their own (js/titlepins.js).

import { state, emit, EVENTS } from './store.js';
import { ICONS, escapeHtml } from './ui.js';
import { smallPixelIconOfRows } from './pixelicon.js';
import { targetOf } from './dom.js';
import { gitPlaceOf } from './gitstatus.js';
import { openTodo, terminalList, markedList } from './todo.js';
import { hostOf } from './workspacetools.js';
import { TOOL } from './workspacetoolrules.js';
import { PIN_PLACE, pinsOf, togglePin } from './titlepins.js';

/** A row's button, by the window it opens. */
const ROW_PIN = '[data-row-pin]';
const PIN_LABEL = 'Pin to terminal rows';
const PIN_TITLE = 'Shown when you point at a terminal in the sidebar';

/** To do and Notepad in whole pixels for the rows' 12px: their windows' 16px icons would blur. */
const TODO_PIN = smallPixelIconOfRows(['...#........', '#.#...######', '.#..........', '', '...#........', '#.#...######', '.#..........', '', '...#........', '#.#...######', '.#..........']);
const NOTEPAD_PIN = smallPixelIconOfRows([
  '..........##',
  '.#####...##.',
  '.#......##..',
  '###....##...',
  '.#....##....',
  '.#...##.....',
  '###..#......',
  '.#........#.',
  '.#........#.',
  '###.......#.',
  '.#........#.',
  '.##########.',
]);

/**
 * What can be pinned, in the menu's order: its icon, whether a terminal's row has it, and what it opens there.
 * @type {Readonly<Record<string, { icon: string, has: (tab: Tab) => boolean, open: (tab: Tab) => void }>>}
 */
const PINNABLE = Object.freeze({
  [TOOL.git]: { icon: ICONS.gitLogo, has: tab => !!gitPlaceOf(tab), open: tab => emit(EVENTS.openGit, { ...gitPlaceOf(tab), onPage: true }) },
  // A row with tasks or a note has To do's mark already, which opens the same list.
  [TOOL.todo]: { icon: TODO_PIN, has: tab => !markedList(tab), open: tab => openTodo(terminalList(tab)) },
  [TOOL.notepad]: { icon: NOTEPAD_PIN, has: () => true, open: () => emit(EVENTS.toggleNotepad) },
});

/** The menu entry of a terminal's row that picks them. @returns {import('./popups.js').MenuItem} */
export const rowPinsItem = () => ({
  label: PIN_LABEL, title: PIN_TITLE, icon: ICONS.pin,
  submenu: () => Object.keys(PINNABLE).map(kind => ({
    label: hostOf(kind).label, checked: pinsOf(PIN_PLACE.row).includes(kind), action: () => togglePin(PIN_PLACE.row, kind),
  })),
});

/** A row's buttons, before its marks. @param {Tab} tab */
export function rowPinsHtml(tab) {
  const buttons = pinsOf(PIN_PLACE.row).filter(kind => PINNABLE[kind]?.has(tab)).map(kind => {
    const label = escapeHtml(hostOf(kind).label);
    return `<span class="row-pin" data-row-pin="${kind}" title="${label}" aria-label="${label}" role="button">${PINNABLE[kind].icon}</span>`;
  });
  return buttons.length ? `<span class="row-pins">${buttons.join('')}</span>` : '';
}

/** The button an event is on, if any. @param {Event} e */
const pinAt = e => /** @type {HTMLElement | null} */ (targetOf(e).closest(ROW_PIN));

/** A click on a button opens its window, or Git's page in the terminal's workspace; true when it was one. @param {MouseEvent} e */
export function onRowPinClick(e) {
  const button = pinAt(e);
  if (!button) return false;
  const row = /** @type {HTMLElement | null} */ (button.closest('[data-tab]'));
  const tab = state.tabs.get(row?.dataset.tab ?? '');
  if (tab) PINNABLE[button.dataset.rowPin ?? '']?.open(tab);
  return true;
}
