// @ts-check
// The sidebar's keys while it has the focus: Up and Down go from row to row, Right and Left open and close a workspace,
// a team run or what a terminal started, Right again goes to its button (a workspace's +) and Left back, Enter or Space goes to it, Escape goes
// back to the terminal.

import { SIDE_OPEN, SIDE_RAIL } from './dom.js';
import { canFocus } from './panelplaces.js';

/** The rows of the list, and of the icon rail. */
const ROWS = ':is(.ws-row, .ag-name, .ag-sub-head, .ag-foot, .tab-row, .closed-step.member, .sg-head, .own-name, .sl-picker, .rail-tile, .rail-add):is(button, [tabindex])';
/** Either of the sidebar's forms. */
const FORMS = `${SIDE_OPEN}, ${SIDE_RAIL}`;
/** The arrow that opens and closes a row (on some the whole row does, and the arrow only shows it), and the class of an open one. */
const FOLD = '.ws-chev';
const OPEN = 'open';
/** The arrow of what a terminal started (js/workerrows.js), which says itself whether they show. */
const STARTED_FOLD = '.worker-fold';
const SHOWN = '[aria-expanded="true"]';
/** A row that is itself the button that opens it: an item of the user's own groups (js/owngrouprows.js), a sub terminal in Agentic (js/agenticsubs.js). */
const foldsItself = (/** @type {HTMLElement} */ row) => row.dataset?.ownFold !== undefined || row.dataset?.agFold !== undefined;
/** The button at a row's end: a workspace's + or menu, a draft run's x. */
const ROW_BUTTON = 'button:is(.ws-new, .ag-menu)';

/**
 * The first row of the sidebar as it shows, else its first button.
 * @param {Element} form
 */
export const firstRow = form => /** @type {HTMLElement | null} */ ([...form.querySelectorAll(ROWS)].find(canFocus) ?? [...form.querySelectorAll('button')].find(canFocus) ?? null);

/**
 * @param {HTMLElement} row
 * @param {number} step
 */
function goToRow(row, step) {
  const rows = [.../** @type {Element} */ (row.closest(FORMS)).querySelectorAll(ROWS)].filter(canFocus);
  /** @type {HTMLElement | undefined} */ (rows[rows.indexOf(row) + step])?.focus();
}

/**
 * Opens or closes a row; false when it doesn't, or is that already.
 * @param {HTMLElement} row
 * @param {boolean} open
 */
function fold(row, open) {
  if (foldsItself(row)) {
    if (row.matches(SHOWN) === open) return false;
    row.click();
    return true;
  }
  const started = /** @type {HTMLElement | null} */ (row.querySelector(STARTED_FOLD));
  const arrow = started ?? /** @type {HTMLElement | null} */ (row.querySelector(FOLD));
  const isOpen = started ? started.matches(SHOWN) : row.classList.contains(OPEN);
  if (!arrow || isOpen === open) return false;
  arrow.click();
  return true;
}

/**
 * To the button at a row's end; false when it has none.
 * @param {HTMLElement} row
 */
function goToButton(row) {
  const button = /** @type {HTMLElement | null} */ (row.querySelector(ROW_BUTTON));
  button?.focus();
  return !!button;
}

/**
 * Back from a row's button to the row; false when it isn't on it.
 * @param {HTMLElement} target
 * @param {HTMLElement} row
 */
function leaveButton(target, row) {
  if (!target.closest(ROW_BUTTON)) return false;
  row.focus();
  return true;
}

/**
 * Runs a key; true when it was one of the sidebar's.
 * @param {KeyboardEvent} e
 * @param {() => void} leave the focus back to the terminal
 */
export function sidebarKey(e, leave) {
  const target = /** @type {HTMLElement} */ (e.target);
  if (e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || target.closest('input, textarea')) return false;
  if (e.key === 'Escape') {
    leave();
    return true;
  }
  const row = /** @type {HTMLElement | null} */ (target.closest(ROWS));
  if (!row) return false;
  switch (e.key) {
    case 'ArrowDown': goToRow(row, 1); return true;
    case 'ArrowUp': goToRow(row, -1); return true;
    case 'ArrowRight': return fold(row, true) || goToButton(row);
    case 'ArrowLeft': return leaveButton(target, row) || fold(row, false);
    // A button does this by itself.
    case 'Enter': case ' ':
      if (target !== row || row.matches('button')) return false;
      row.click();
      return true;
    default: return false;
  }
}
