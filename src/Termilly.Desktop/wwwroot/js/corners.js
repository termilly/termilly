// @ts-check
// The shape of the app's corners (Settings › Appearance › Layout), a trial until one is picked: rounded, or cut at the
// top left and bottom right. The root element's data attribute carries it to css/corners.css; detached windows take
// the page's root attributes along.

import { state, on, EVENTS } from './store.js';
import { SETTING_VALUES } from './constants.js';

/** The root's data attribute (data-corner-shape) css/corners.css reads. */
const SHAPE_ATTRIBUTE = 'cornerShape';

/** Cut corners need the engine to draw them (WebView2 does; WebKit doesn't yet): without that the setting isn't offered. */
export const CORNERS_CAN_BE_CUT = globalThis.CSS?.supports?.('corner-shape', 'bevel') ?? false;

function apply() {
  document.documentElement.dataset[SHAPE_ATTRIBUTE] = state.settings.interface.corners ?? SETTING_VALUES.corners.default;
}

apply();
on(EVENTS.settings, apply);
