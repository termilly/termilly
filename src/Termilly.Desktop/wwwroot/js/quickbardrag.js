// @ts-check
// Dragging onto and along the Quick bar (js/quickbar.js). A title bar button dragged down onto the row is
// added there: js/toolbar.js hands the drag over while the pointer is on the row, its group staying where it was, and a
// copy of the button follows the pointer. A button dragged along the row (the rail's stack, Minimal's strip) goes with the
// pointer, the others sliding aside as it passes them, and stays there when let go; dragged off it and let go, it goes.

import { state } from './store.js';
import { targetOf, swallowNextClick } from './dom.js';
import { setButtonDrop, setButtonMenu } from './toolbar.js';
import { placeFor, within } from './quickbarslots.js';
import { strip, railStrip, titleStrip, toolIcon, showSlot, renderQuickBar, addToQuickBar, moveInQuickBar, removeFromQuickBar, toolKey, inQuickBar, quickBarItemFor, QUICK_KIND } from './quickbar.js';
import { toolName } from './toolnames.js';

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
const DRAG_CLASS = Object.freeze({ ghost: 'qb-ghost', dragged: 'qb-dragged', leaving: 'qb-leaving', dragging: 'qb-dragging' });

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

// A title bar button's right-click pins it to the Quick bar too, or unpins it.
setButtonMenu(quickBarItemFor);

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

/** A button's place in the row's layout, whatever slide or drag it shows with. @param {HTMLElement} b */
const placeOf = b => ({ x: b.offsetLeft, y: b.offsetTop });

/**
 * Slides a button from where it showed to where it is now.
 * @param {HTMLElement} b @param {number} dx @param {number} dy how far off its place it showed
 */
const slideFrom = (b, dx, dy) => b.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: IN_PLACE }], { duration: SLIDE_MS, easing: 'ease-out' });

/**
 * A held button put at another place in its row, the buttons it passes sliding aside from where they show now
 * (mid-slide too).
 * @param {HTMLElement[]} buttons the row's, in their order
 * @param {HTMLElement} button
 * @param {number} to
 */
function putAt(buttons, button, to) {
  const others = buttons.filter(b => b !== button);
  const was = new Map(others.map(b => [b, b.getBoundingClientRect()]));
  for (const b of others) for (const slide of b.getAnimations()) slide.cancel();
  if (to > buttons.indexOf(button)) buttons[to].after(button);
  else buttons[to].before(button);
  for (const [b, r] of was) {
    const now = b.getBoundingClientRect();
    if (now.left !== r.left || now.top !== r.top) slideFrom(b, r.left - now.left, r.top - now.top);
  }
}

/**
 * A held button kept at the pointer within its row, taking the place it's over (js/quickbarslots.js).
 * @param {HTMLElement} row @param {HTMLElement} button
 * @param {import('./quickbarslots.js').Place} pointer where the pointer holds it
 */
function placeHeld(row, button, pointer) {
  const buttons = rowButtons(row);
  const places = buttons.map(placeOf);
  const at = within(places, pointer);
  const current = buttons.indexOf(button);
  const to = placeFor(places, current, at);
  if (to !== current) putAt(buttons, button, to);
  const place = placeOf(button);
  button.style.transform = `translate(${at.x - place.x}px, ${at.y - place.y}px)`;
}

/** A button let go slides from the pointer into its place. @param {HTMLElement} button */
function settle(button) {
  const { m41, m42 } = new DOMMatrixReadOnly(getComputedStyle(button).transform);
  button.style.transform = '';
  slideFrom(button, m41, m42);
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
 * A button held and dragged: along the row it goes with the pointer and stays where it's let go; off the row it goes. A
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
  const grabbed = placeOf(button);
  const startedAt = rowButtons(row).indexOf(button);
  let dragging = false;
  const stillHeld = () => row.contains(button) && button.dataset.quick === String(from) && state.quickBar[from] === entry;
  /** @param {PointerEvent} ev */
  const heldAt = ev => ({ x: grabbed.x + ev.clientX - e.clientX, y: grabbed.y + ev.clientY - e.clientY });
  /** @param {PointerEvent} ev */
  const move = ev => {
    if (!dragging && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < DRAG_START_PX) return;
    // The row was drawn again under it: the drag is over, the buttons light up again.
    if (!stillHeld()) return row.classList.remove(DRAG_CLASS.dragging);
    dragging = true;
    button.classList.add(DRAG_CLASS.dragged);
    // The buttons the pointer passes over don't light up as if it were on them.
    row.classList.add(DRAG_CLASS.dragging);
    const on = onRow(row, ev.clientX, ev.clientY);
    button.classList.toggle(DRAG_CLASS.leaving, !on);
    if (on) placeHeld(row, button, heldAt(ev));
  };
  /** @param {PointerEvent} ev */
  const up = ev => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    if (!dragging) return;
    row.classList.remove(DRAG_CLASS.dragging);
    // The system took the pointer away, or the row changed under it: nothing moves.
    if (ev.type === 'pointercancel' || !stillHeld()) return renderQuickBar();
    swallowNextClick();
    if (!onRow(row, ev.clientX, ev.clientY)) return removeFromQuickBar(from);
    // Where it's let go counts too, should it be over another place by then.
    placeHeld(row, button, heldAt(ev));
    settle(button);
    // Back where it started (or never moved): the saved order stays, hidden buttons around it too.
    if (rowButtons(row).indexOf(button) === startedAt) return renderQuickBar();
    moveInQuickBar(from, heldPlace(row, button, from));
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}

for (const row of [strip, railStrip, titleStrip]) row.addEventListener('pointerdown', e => dragQuickButton(row, e));
