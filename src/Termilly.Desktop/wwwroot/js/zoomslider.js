// @ts-check
// Makes the app's zoom sliders work (js/zoomrules.js draws them), wherever they are on the page: the percentage follows
// the slider as it moves, and the zoom is set once it's let go. Not while it moves: zooming scales the whole page, so
// the slider would slide away from under the pointer.

import { state, GROUPS } from './store.js';
import { updateSettings, DEFAULT_ZOOM } from './preferences.js';
import { clampZoom, zoomOf, zoomText, ZOOM_SLIDER_CLASS, ZOOM_VALUE_CLASS } from './zoomrules.js';
import { setRange } from './settings/controls.js';
import { targetOf } from './dom.js';

export const ZOOM_SLIDER = `.${ZOOM_SLIDER_CLASS}`;
const ZOOM_VALUE = `.${ZOOM_VALUE_CLASS}`;
/** A slider while the mouse drags it. */
export const ZOOM_SLIDER_HELD = `${ZOOM_SLIDER}:active`;
/** The slider and its percentage: the two the keyboard can be on. */
export const ZOOM_CONTROLS = [ZOOM_SLIDER, ZOOM_VALUE];

/** Sets the whole app's size. @param {number} percent */
export const setZoom = percent => updateSettings(GROUPS.interface, { zoom: clampZoom(percent) });

/**
 * Shows a zoom on a slider and the percentage after it.
 * @param {HTMLInputElement} slider
 * @param {number} percent
 */
function show(slider, percent) {
  setRange(slider, percent);
  const value = slider.nextElementSibling;
  if (value?.matches(ZOOM_VALUE)) value.textContent = zoomText(percent);
}

/**
 * Sets the sliders under an element to the zoom now; one being dragged is left alone.
 * @param {ParentNode} root
 */
export function syncZoomSliders(root) {
  for (const slider of /** @type {NodeListOf<HTMLInputElement>} */ (root.querySelectorAll(ZOOM_SLIDER))) {
    if (!slider.matches(ZOOM_SLIDER_HELD)) show(slider, zoomOf(state.settings));
  }
}

/** The slider an event came from, or null. @param {Event} e */
const sliderOf = e => /** @type {HTMLInputElement | null} */ (targetOf(e).closest(ZOOM_SLIDER));

document.addEventListener('input', e => {
  const slider = sliderOf(e);
  if (slider) show(slider, Number(slider.value));
});
document.addEventListener('change', e => {
  const slider = sliderOf(e);
  if (slider) setZoom(Number(slider.value));
});
document.addEventListener('click', e => {
  if (targetOf(e).closest(ZOOM_VALUE)) setZoom(DEFAULT_ZOOM);
});
