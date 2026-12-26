// @ts-check
// Dragging the title bar's buttons (js/toolbar.js) from edge to edge: a group held by one of its buttons follows the
// pointer to the nearest edge and slides along the free room there, past the groups it meets. Out of a form the logo opens
// (js/toolbarform.js) it goes the same way, and back into it; and a button can be dropped somewhere of its own.

import { state, persist } from './store.js';
import { closeAll } from './popups.js';
import { holdTitleBar, TITLEBAR_HOLD } from './titlebarhold.js';
import { bars, barsIn, put, sequence, slide, track, isHosted, hasForm, isInForm, formBox } from './toolbar.js';
import { find, targetOf, isAcross, nearestEdge, edgeAt, isInside, overlaps, swallowNextClick, DOCK_BAND_PX, DOCK_SIDE } from './dom.js';
import { BESIDE, fraction, placeOf, sameSpot, passing, besideIn, lastIn, pastAt } from './barplace.js';

/** @typedef {import('./toolbar.js').Bar} Bar */
/** @typedef {import('./toolbar.js').Track} Track */
/** @typedef {import('./store.js').ToolbarState} ToolbarState */
/** @typedef {import('./dom.js').Box} Box */
/**
 * A group's drag: the button it's held by, where in the group that is (a fraction of its length; null from a form,
 * where the group has no box of its own), and the group's place and the groups' order as it began. From a form also
 * its box and the button's as it began: the form changes size as the group leaves it, and one that opens over a docked
 * group being dragged has no say in where it goes.
 * @typedef {{ button: HTMLElement, grab: number | null, saved: ToolbarState, order: string[], from: { form: Box, button: Box } | null }} Drag
 */

/** How far the pointer goes with a button held before it drags the group instead of clicking the button (px). */
const DRAG_START_PX = 5;
/**
 * Somewhere else a dragged button can be dropped, apart from its group (js/quickbardrag.js: the Quick bar).
 * over says whether the pointer is on it now, and shows where it would go; while it is, the group stays where it was,
 * and the form it was dragged out of has again the box it had then (`form`).
 * @typedef {(button: HTMLElement, x: number, y: number, form?: Box | null) => T} AtPointer
 * @template T
 */
/** `start` comes first, with everything where it was. @typedef {{ start: () => void, over: AtPointer<boolean>, drop: AtPointer<void>, leave: () => void }} ButtonDrop */
/** @type {ButtonDrop | null} */
let buttonDrop = null;
/** Lets a dragged button be dropped somewhere of its own. @param {ButtonDrop} drop */
export const setButtonDrop = drop => { buttonDrop = drop; };

/** @type {(isCovered: boolean) => void} */
let dragEnded = () => {};
/** Calls `fn` when a drag has ended, with whether an open form covers where the group went. @param {typeof dragEnded} fn */
export const onDragEnded = fn => { dragEnded = fn; };

/** Whether an open form covers a docked group, or some of it. @param {Bar} bar */
function isUnderForm(bar) {
  const form = formBox();
  return !!form && !isInForm(bar) && overlaps(form, bar.el.getBoundingClientRect());
}

/** The body's class while a group is dragged, and the dragged group's (app.css). */
const MOVING = 'moving-bar';
const DRAGGED = 'moving';

const search = find(document, '#search-button');

/**
 * How far into a group on an edge its button's middle is (px).
 * @param {Bar} bar
 * @param {Track} t
 * @param {HTMLElement} button
 */
function middleOf(bar, t, button) {
  const box = button.getBoundingClientRect();
  return (t.across ? box.left + box.width / 2 : box.top + box.height / 2) - (t.natural + bar.shift);
}

/**
 * How far from the start of its room the pointer puts a group, the grabbed point under it (page pixels), or the
 * grabbed button's middle out of a form. Not held to the room, so past its ends it can pass a group kept at an end,
 * also where there's no room at all.
 * @param {Bar} bar
 * @param {PointerEvent} ev
 * @param {Drag} drag
 */
function offsetFor(bar, ev, { button, grab }) {
  const t = track(bar);
  return (t.across ? ev.clientX : ev.clientY) - (grab === null ? middleOf(bar, t, button) : grab * t.length) - t.start;
}

/**
 * The edge a dragged group goes to: the nearest. Over the form it was dragged out of (or the bar at the window's bottom)
 * that's the top one, the form's, but
 * right at the window's edge, which the form may cover, it docks there, once off its button's own place.
 * @param {PointerEvent} ev
 * @param {Drag} drag
 */
function edgeFor({ clientX: x, clientY: y }, { from }) {
  const view = { left: 0, top: 0, right: globalThis.innerWidth, bottom: globalThis.innerHeight };
  const stays = from && isInside(from.form, x, y) && (isInside(from.button, x, y) || !edgeAt(view, x, y, DOCK_BAND_PX));
  return stays ? DOCK_SIDE.top : nearestEdge(x, y);
}

/**
 * Follows the pointer while a group is dragged: onto the nearest edge, the grabbed point (a fraction of its length,
 * the same button either way round) under the pointer. Passing another group there puts it on the other side of it,
 * and where along is worked out again from there.
 * @param {Bar} bar
 * @param {PointerEvent} ev
 * @param {Drag} drag
 */
function follow(bar, ev, drag) {
  const side = edgeFor(ev, drag);
  const box = search.getBoundingClientRect();
  const beside = ev.clientX < box.left + box.width / 2 ? BESIDE.left : BESIDE.right;
  const was = bar.place;
  if (hasForm() && side === DOCK_SIDE.top) {
    // Nowhere to slide in a form's list. Back in the one it was dragged out of, nothing changed.
    if (was.side === side) return;
    if (placeOf(drag.saved).side === side) return backToStart(bar, drag);
    bar.saved = { ...was, side };
    put();
    slide();
    return;
  }
  if (!sameSpot(was, { side, beside, at: was.at })) {
    state.toolOrder = lastIn(sequence(), bar.name);
    bar.saved = { side, beside: side === DOCK_SIDE.top ? beside : was.beside };
    put();
  }
  settle(bar, offsetFor(bar, ev, drag));
  slide();
}

/**
 * A dragged group meeting others on its edge, the pointer putting it `offset` pixels from the start of its room:
 * past one by its length, it goes to its other side and on to the next, and the saved order says so, kept at the same
 * place or not; partway, it stays on its own side pressed against it, so it neither covers it nor jumps back and forth.
 * @param {Bar} bar
 * @param {number} offset
 */
function settle(bar, offset) {
  let px = offset;
  for (;;) {
    const group = barsIn(/** @type {HTMLElement} */ (bar.el.parentElement));
    const i = group.indexOf(bar);
    const room = track(bar).room;
    const ahead = group[i - 1], behind = group[i + 1];
    const other = ahead && px < ahead.place.at * room ? ahead : behind && px > behind.place.at * room ? behind : null;
    if (!other) break;
    const box = other.el.getBoundingClientRect();
    const toEnd = other === behind;
    const otherPx = other.place.at * room;
    px = passing(px, otherPx, isAcross(other.place.side) ? box.width : box.height, toEnd);
    const pressed = px === otherPx;
    // Kept level with it, or past it: either way the saved order says which side of it it's on.
    state.toolOrder = besideIn(sequence(), bar.name, other.name, toEnd !== pressed);
    bar.saved = { ...bar.saved, at: pressed ? other.place.at : pastAt(atOf(bar, px, room), other.place.at, toEnd) };
    put();
    if (pressed) return;
  }
  bar.saved = { ...bar.saved, at: atOf(bar, px, track(bar).room) };
  put();
}

/**
 * Where along its edge a group is kept, from where in its room it is (px); with no room, where it was.
 * @param {Bar} bar
 * @param {number} px
 * @param {number} room
 */
const atOf = (bar, px, room) => (room ? fraction(px / room) : bar.place.at);

/** A dragged group where it was when the drag began, and the groups in the order they had. @param {Bar} bar @param {Drag} drag */
function backToStart(bar, drag) {
  bar.saved = drag.saved;
  state.toolOrder = drag.order;
  put();
  slide();
}

/**
 * A group dragged onto somewhere a button can be dropped (over): back where it was when the drag began, and kept
 * there while the pointer stays; moving off, it follows the pointer again. Returns whether it's held now.
 * @param {Bar} bar
 * @param {Drag} drag
 * @param {boolean} held
 * @param {boolean} over
 */
function holdFor(bar, drag, held, over) {
  if (over && !held) backToStart(bar, drag);
  if (!over && held) buttonDrop?.leave();
  return over;
}

/**
 * A group held by one of its buttons: past a few pixels it follows the pointer from edge to edge, or the button is
 * dropped somewhere of its own (buttonDrop) while the group waits where it was.
 * @param {Bar} bar
 * @param {PointerEvent} e
 */
function dragGroup(bar, e) {
  const from = { x: e.clientX, y: e.clientY };
  const grabbed = /** @type {HTMLElement} */ (targetOf(e).closest('button'));
  let dropping = false;
  const t = track(bar);
  const grab = t.length ? ((t.across ? e.clientX : e.clientY) - (t.natural + bar.shift)) / t.length : null;
  const form = isInForm(bar) ? formBox() : null;
  /** @type {Drag} */
  const drag = { button: grabbed, grab, saved: { ...bar.saved }, order: [...state.toolOrder], from: form && { form, button: grabbed.getBoundingClientRect() } };
  const body = document.body;
  /** @param {PointerEvent} ev */
  const move = ev => {
    if (!body.classList.contains(MOVING)) {
      if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < DRAG_START_PX) return;
      // Captured by the page, not the group: the group leaves its place in the page as it changes edge.
      body.setPointerCapture(e.pointerId);
      body.classList.add(MOVING);
      buttonDrop?.start();
      holdTitleBar(TITLEBAR_HOLD.drag, true);
      bar.el.classList.add(DRAGGED);
      closeAll();
    }
    dropping = holdFor(bar, drag, dropping, buttonDrop?.over(grabbed, ev.clientX, ev.clientY, drag.from?.form) ?? false);
    if (!dropping) follow(bar, ev, drag);
  };
  /** @param {PointerEvent} ev */
  const up = ev => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    if (!body.classList.contains(MOVING)) return;
    // Dropped where it was let go: the last move may have been on the row and the release off it, or the other way round.
    const dropped = ev.type === 'pointerup' && (buttonDrop?.over(grabbed, ev.clientX, ev.clientY, drag.from?.form) ?? false);
    dropping = holdFor(bar, drag, dropping, dropped);
    if (dropped) buttonDrop?.drop(grabbed, ev.clientX, ev.clientY, drag.from?.form);
    // With a form, the edge or the form it goes to is by where it's let go too.
    else if (hasForm() && ev.type === 'pointerup') follow(bar, ev, drag);
    body.classList.remove(MOVING);
    holdTitleBar(TITLEBAR_HOLD.drag, false);
    bar.el.classList.remove(DRAGGED);
    swallowNextClick();
    persist();
    dragEnded(isUnderForm(bar));
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}

for (const b of bars) {
  b.el.addEventListener('pointerdown', e => {
    if (!isHosted() && e.button === 0 && targetOf(e).closest('button')) dragGroup(b, e);
  });
}
