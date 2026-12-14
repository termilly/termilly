// @ts-check
// The app's zoom (the whole app's size in percent) as a slider with its percentage: what the window status bar and
// Settings › Appearance › Text both show. No page here: the rules and the HTML only (js/zoomslider.js makes it work).

import { INTERFACE_SETTINGS } from './constants.js';

const { defaultZoom, minZoom, maxZoom, zoomStep } = INTERFACE_SETTINGS;

/** The slider and the percentage after it, which goes back to the designed size. */
export const ZOOM_SLIDER_CLASS = 'zoom-slider';
export const ZOOM_VALUE_CLASS = 'zoom-value';

const PERCENT = 100;

/** A zoom inside the range the host accepts. @param {number} percent */
export const clampZoom = percent => Math.min(maxZoom, Math.max(minZoom, percent));

/** The zoom of these settings; the designed size until one is set. @param {{ interface?: { zoom?: number } }} settings */
export const zoomOf = settings => settings.interface?.zoom ?? defaultZoom;

/** @param {number} percent */
export const zoomText = percent => `${percent}%`;

/** How much of the slider's track is filled at a zoom (the --fill of .set-range). @param {number} percent */
export const zoomFill = percent => `${((clampZoom(percent) - minZoom) / (maxZoom - minZoom)) * PERCENT}%`;

/**
 * The slider and its percentage.
 * @param {number} percent the zoom now
 * @param {string} [valueClass] more classes for the percentage, as where it sits needs
 */
export const zoomSliderHtml = (percent, valueClass = '') => `<input class="set-range ${ZOOM_SLIDER_CLASS}" type="range" min="${minZoom}" max="${maxZoom}" step="${zoomStep}" value="${percent}" style="--fill:${zoomFill(percent)}" aria-label="Zoom" title="Zoom (Ctrl Shift + and -)">`
  + `<button class="${ZOOM_VALUE_CLASS}${valueClass ? ` ${valueClass}` : ''}" title="Reset zoom (Ctrl Shift 0)">${zoomText(percent)}</button>`;
