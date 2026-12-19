// @ts-check
// Makes the app's zoom buttons work (js/zoomrules.js draws them), wherever they are on the page: - and + go a step,
// and the percentage between them goes back to 100%.

import { state, GROUPS } from './store.js';
import { updateSettings, DEFAULT_ZOOM } from './preferences.js';
import { clampZoom, zoomOf, zoomStepped, zoomText, ZOOM_OUT_CLASS, ZOOM_IN_CLASS, ZOOM_VALUE_CLASS } from './zoomrules.js';
import { targetOf } from './dom.js';

const ZOOM_VALUE = `.${ZOOM_VALUE_CLASS}`;
/** The three buttons, in their order: the ones the keyboard can be on. */
export const ZOOM_CONTROLS = [`.${ZOOM_OUT_CLASS}`, ZOOM_VALUE, `.${ZOOM_IN_CLASS}`];

/**
 * How many steps each button goes; the percentage is not here, it goes back to the designed size.
 * @type {Readonly<Record<string, number>>}
 */
const STEPS = Object.freeze({ [ZOOM_OUT_CLASS]: -1, [ZOOM_IN_CLASS]: 1 });

/** Sets the whole app's size. @param {number} percent */
export const setZoom = percent => updateSettings(GROUPS.interface, { zoom: clampZoom(percent) });

/**
 * Shows the zoom now in the percentages under an element.
 * @param {ParentNode} root
 */
export function syncZoomSteps(root) {
  for (const value of root.querySelectorAll(ZOOM_VALUE)) value.textContent = zoomText(zoomOf(state.settings));
}

document.addEventListener('click', e => {
  const button = targetOf(e).closest(ZOOM_CONTROLS.join(', '));
  if (!button) return;
  const name = Object.keys(STEPS).find(c => button.classList.contains(c));
  setZoom(name ? zoomStepped(zoomOf(state.settings), STEPS[name]) : DEFAULT_ZOOM);
});
