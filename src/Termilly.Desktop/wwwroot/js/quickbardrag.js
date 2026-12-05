// @ts-check
// Dragging onto and along the Quick bar (js/quickbar.js). A title bar button dragged down onto the row is
// added there: js/toolbar.js hands the drag over while the pointer is on the row, its group staying where it was, and a
// copy of the button follows the pointer. A button dragged along the row (the rail's stack, Minimal's strip) takes its
// new place as the pointer moves, the others sliding aside, and stays there when let go; dragged off it and let go, it goes.

import { state } from './store.js';
import { targetOf, swallowNextClick } from './dom.js';
import { setButtonDrop } from './toolbar.js';
import { strip, railStrip, titleStrip, toolIcon, showSlot, renderQuickBar, addToQuickBar, moveInQuickBar, removeFromQuickBar, toolKey, toolName, inQuickBar, QUICK_KIND } from './quickbar.js';

/** How far the pointer goes with a button held before it drags it instead of clicking it (px). */
const DRAG_START_PX = 5;
/** How far around the row the pointer still counts as on it, so a drop needn't be aimed exactly (px). */
const REACH_PX = 16;
/**
 * How close to the window's edge a dragged title bar button still docks its group there rather than going into the row
 * (px): the row sits in the window's bottom-left corner, where a group is also docked at the bottom or on the left.
 */
const DOCK_BAND_PX = 16;
/** The copy of a dragged button under the pointer, a little off it so it doesn't hide where it goes (px). */
const GHOST_OFFSET_PX = 10;
/** How long the other buttons take to slide aside for a dragged one (ms). */
const SLIDE_MS = 120;
/** A slide's end: the button where the row now puts it. */
const IN_PLACE = 'none';
/** The classes a drag draws with (css/sidebar.css). */
const DRAG_CLASS = Object.freeze({ ghost: 'qb-ghost', dragged: 'qb-dragged', leaving: 'qb-leaving' });

/** @type {HTMLElement | null} */
let ghost = null;

/** The row on screen: the sidebar's, or the rail's while it's closed. */
const shownRow = () => (state.sidebar.open ? strip : railStrip);

/** Whether the pointer is on a row, or near it. @param {HTMLElement} row @param {number} x @param {number} y */
function onRow(row, x, y) {
  const r = row.getBoundingClientRect();
  return r.width > 0 && x >= r.left - REACH_PX && x <= r.right + REACH_PX && y >= r.top - REACH_PX && y <= r.bottom + REACH_PX;
}

/**
 * Whether a title bar button dragged there goes into the row: on it, and not so near the window's edge that it docks.
 * @param {HTMLElement} row
 * @param {number} x
 * @param {number} y
 */
const dropsIn = (row, x, y) => onRow(row, x, y) && x > DOCK_BAND_PX && y < globalThis.innerHeight - DOCK_BAND_PX;

/**
 * The place in the row under the pointer: before the first button whose middle is past it, or at the end.
 * @param {HTMLElement} row
 * @param {number} x
 * @param {number} y
 */
function placeAt(row, x, y) {
  // The rail stacks its buttons; the row and Minimal's strip line them up.
  const across = row !== railStrip;
  const buttons = [.../** @type {NodeListOf<HTMLElement>} */ (row.querySelectorAll('[data-quick]'))];
  const next = buttons.find(b => {
    const r = b.getBoundingClientRect();
    return across ? x < r.left + r.width / 2 : y < r.top + r.height / 2;
  });
  return next ? Number(next.dataset.quick) : state.quickBar.length;
}

/** The dragged button's copy, at the pointer. @param {HTMLElement} button @param {number} x @param {number} y */
function moveGhost(button, x, y) {
  if (!ghost) {
    ghost = document.createElement('div');
    ghost.className = DRAG_CLASS.ghost;
    ghost.innerHTML = toolIcon(button);
    document.body.append(ghost);
  }
  ghost.style.left = `${x + GHOST_OFFSET_PX}px`;
  ghost.style.top = `${y + GHOST_OFFSET_PX}px`;
}

function endDrop() {
  ghost?.remove();
  ghost = null;
  showSlot(null);
}

setButtonDrop({
  over(button, x, y) {
    const row = shownRow();
    const key = toolKey(button);
    if (!key || !dropsIn(row, x, y)) {
      endDrop();
      return false;
    }
    moveGhost(button, x, y);
    const name = toolName(button);
    showSlot(row === strip ? { at: placeAt(row, x, y), label: `${inQuickBar({ kind: QUICK_KIND.tool, id: key }) ? 'Move' : 'Add'} ${name} here` } : null);
    return true;
  },
  drop(button, x, y) {
    const row = shownRow();
    if (!dropsIn(row, x, y)) return endDrop();
    const at = placeAt(row, x, y);
    endDrop();
    addToQuickBar({ kind: QUICK_KIND.tool, id: toolKey(button) }, at);
  },
  leave: endDrop,
});

/** A row's buttons, in the order they show. @param {HTMLElement} row */
const rowButtons = row => [.../** @type {NodeListOf<HTMLElement>} */ (row.querySelectorAll('[data-quick]'))];

/**
 * Where a button sits in the row's layout, its slide (an animated transform) left out: what the pointer is measured
 * against, so a button still sliding aside doesn't swap back under a pointer that hardly moved.
 * @param {HTMLElement} b
 */
function laidOut(b) {
  const r = b.getBoundingClientRect();
  const { m41, m42 } = new DOMMatrixReadOnly(getComputedStyle(b).transform);
  return { left: r.left - m41, top: r.top - m42, width: r.width, height: r.height };
}

/**
 * A held button put where the pointer is along its row: before the first other button whose middle is past the pointer,
 * or after the last. The buttons it passes slide aside from where they show now (mid-slide too) to their new place.
 * @param {HTMLElement} row @param {HTMLElement} button @param {number} x @param {number} y
 */
function placeHeld(row, button, x, y) {
  const across = row !== railStrip;
  const others = rowButtons(row).filter(b => b !== button);
  const next = others.find(b => {
    const r = laidOut(b);
    return across ? x < r.left + r.width / 2 : y < r.top + r.height / 2;
  });
  const last = others.at(-1);
  const after = rowButtons(row)[rowButtons(row).indexOf(button) + 1];
  if (next ? after === next : !last || !after) return;
  const was = new Map(others.map(b => [b, b.getBoundingClientRect()]));
  for (const b of others) for (const slide of b.getAnimations()) slide.cancel();
  if (next) next.before(button);
  else last?.after(button);
  for (const [b, r] of was) {
    const now = b.getBoundingClientRect();
    if (now.left === r.left && now.top === r.top) continue;
    b.animate([{ transform: `translate(${r.left - now.left}px, ${r.top - now.top}px)` }, { transform: IN_PLACE }], { duration: SLIDE_MS, easing: 'ease-out' });
  }
}

/**
 * The saved place a held button was put at: before the button now after it (by that one's saved place), or at the
 * end. Buttons that don't show (a profile gone) keep their places around it.
 * @param {HTMLElement} row @param {HTMLElement} button @param {number} from its saved place
 */
function heldPlace(row, button, from) {
  const buttons = rowButtons(row);
  const after = buttons[buttons.indexOf(button) + 1];
  const to = after ? Number(after.dataset.quick) : state.quickBar.length;
  return to > from ? to - 1 : to;
}

/**
 * A button held and dragged: along the row it takes its place as it goes, and stays there; off the row it goes. A
 * short move stays a click. Should the row be drawn again meanwhile (a change from elsewhere), the drag ends and nothing
 * moves.
 * @param {HTMLElement} row
 * @param {PointerEvent} e
 */
function dragQuickButton(row, e) {
  const button = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-quick]'));
  if (!button || e.button !== 0) return;
  const from = Number(button.dataset.quick);
  const entry = state.quickBar[from];
  let dragging = false;
  const stillHeld = () => row.contains(button) && button.dataset.quick === String(from) && state.quickBar[from] === entry;
  /** @param {PointerEvent} ev */
  const move = ev => {
    if (!dragging && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < DRAG_START_PX) return;
    if (!stillHeld()) return;
    dragging = true;
    button.classList.add(DRAG_CLASS.dragged);
    const on = onRow(row, ev.clientX, ev.clientY);
    button.classList.toggle(DRAG_CLASS.leaving, !on);
    if (on) placeHeld(row, button, ev.clientX, ev.clientY);
  };
  /** @param {PointerEvent} ev */
  const up = ev => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    if (!dragging) return;
    for (const b of rowButtons(row)) for (const slide of b.getAnimations()) slide.cancel();
    // The system took the pointer away, or the row changed under it: nothing moves.
    if (ev.type === 'pointercancel' || !stillHeld()) return renderQuickBar();
    swallowNextClick();
    if (!onRow(row, ev.clientX, ev.clientY)) return removeFromQuickBar(from);
    moveInQuickBar(from, heldPlace(row, button, from));
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}

for (const row of [strip, railStrip, titleStrip]) row.addEventListener('pointerdown', e => dragQuickButton(row, e));
