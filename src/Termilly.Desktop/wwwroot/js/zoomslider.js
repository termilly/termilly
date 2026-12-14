// @ts-check
// Makes the app's zoom sliders work (js/zoomrules.js draws them), wherever they are on the page: the zoom follows the
// slider as it moves, and the percentage's click goes back to 100%. The drag is done here, not by the slider itself:
// each step scales the whole page, the slider with it, so where the pointer is on the page says nothing. Where it is
// across the window does (zoomAtPointer), measured against the track as it was when the drag began.

import { state, GROUPS } from './store.js';
import { updateSettings, saveNow, DEFAULT_ZOOM } from './preferences.js';
import { clampZoom, zoomOf, zoomText, zoomAtPointer, grabOffset, ZOOM_SLIDER_CLASS, ZOOM_VALUE_CLASS } from './zoomrules.js';
import { setRange } from './settings/controls.js';
import { targetOf, DRAG_ENDS } from './dom.js';

export const ZOOM_SLIDER = `.${ZOOM_SLIDER_CLASS}`;
const ZOOM_VALUE = `.${ZOOM_VALUE_CLASS}`;
/** The slider and its percentage: the two the keyboard can be on. */
export const ZOOM_CONTROLS = [ZOOM_SLIDER, ZOOM_VALUE];

/**
 * The drag going on, or null: whose pointer it is, the slider's track as parts of the window's width when it began,
 * and how far from the knob's middle the pointer holds it.
 * @type {{ pointer: number, track: { left: number, width: number }, offset: number } | null}
 */
let dragged = null;
/** Who to tell that a drag ended. @type {Array<() => void>} */
const dragEnded = [];

/** Whether a zoom slider is being dragged: what redraws its surroundings waits. */
export const zoomDragged = () => !!dragged;
/** @param {() => void} fn called when a drag ends */
export const onZoomDragEnd = fn => { dragEnded.push(fn); };

/**
 * Sets the whole app's size, at once: the host zooms when the setting is saved.
 * @param {number} percent
 */
export function setZoom(percent) {
  const zoom = clampZoom(percent);
  if (zoom === zoomOf(state.settings)) return;
  updateSettings(GROUPS.interface, { zoom });
  saveNow();
}

/**
 * Sets the sliders under an element, and the percentage after each, to the zoom now.
 * @param {ParentNode} root
 */
export function syncZoomSliders(root) {
  const zoom = zoomOf(state.settings);
  for (const slider of /** @type {NodeListOf<HTMLInputElement>} */ (root.querySelectorAll(ZOOM_SLIDER))) {
    setRange(slider, zoom);
    const value = slider.nextElementSibling;
    if (value?.matches(ZOOM_VALUE)) value.textContent = zoomText(zoom);
  }
}

/** Where the pointer is across the window, 0 to 1. @param {PointerEvent} e */
const across = e => e.clientX / innerWidth;

/** The zoom under the pointer, on every slider on the page. @param {PointerEvent} e */
function dragTo(e) {
  if (!dragged || e.pointerId !== dragged.pointer) return;
  setZoom(zoomAtPointer(across(e) - dragged.offset, dragged.track));
  syncZoomSliders(document);
}

function endDrag() {
  if (!dragged) return;
  dragged = null;
  for (const fn of dragEnded) fn();
}

document.addEventListener('pointerdown', e => {
  const slider = /** @type {HTMLElement | null} */ (targetOf(e).closest(ZOOM_SLIDER));
  if (!slider || e.button) return;
  // The slider's own drag would read the pointer off the page it is scaling.
  e.preventDefault();
  slider.focus();
  const box = slider.getBoundingClientRect();
  const track = { left: box.left / innerWidth, width: box.width / innerWidth };
  dragged = { pointer: e.pointerId, track, offset: grabOffset(across(e), zoomOf(state.settings), track) };
  dragTo(e);
  // The pointer stays this drag's outside the window too; the page's root, as the slider may be drawn anew meanwhile.
  document.documentElement.setPointerCapture(e.pointerId);
});
document.addEventListener('pointermove', dragTo);
// Ends when the button is let go, and when the pointer is taken away without that (the system cancelled it, another
// window came in front): a drag left on would go on zooming at every move of the mouse.
for (const type of [...DRAG_ENDS, 'pointercancel']) document.addEventListener(type, endDrag);
addEventListener('blur', endDrag);

// The arrow keys on a slider.
document.addEventListener('input', e => {
  const slider = /** @type {HTMLInputElement | null} */ (targetOf(e).closest(ZOOM_SLIDER));
  if (slider) setZoom(Number(slider.value));
});
document.addEventListener('click', e => {
  if (targetOf(e).closest(ZOOM_VALUE)) setZoom(DEFAULT_ZOOM);
});
