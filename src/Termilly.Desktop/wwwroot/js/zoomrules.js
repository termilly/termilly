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

/** The zoom's steps: the slider's stops. @param {number} percent */
const toStep = percent => Math.round(percent / zoomStep) * zoomStep;

/**
 * The zoom under the pointer on a slider's track. Both are parts of the window's width (0 to 1), which zooming leaves
 * as they are: the page's own pixels change size with every step, so they can't say where the pointer is.
 * @param {number} pointer where the pointer is across the window
 * @param {{ left: number, width: number }} track where the track was when the drag began
 */
export const zoomAtPointer = (pointer, track) => clampZoom(toStep(minZoom + ((pointer - track.left) / track.width) * (maxZoom - minZoom)));

/**
 * Where a zoom is on a track, across the window: zoomAtPointer the other way round.
 * @param {number} percent
 * @param {{ left: number, width: number }} track
 */
export const pointerAtZoom = (percent, track) => track.left + ((clampZoom(percent) - minZoom) / (maxZoom - minZoom)) * track.width;

/**
 * How far from the knob's middle the pointer took hold of it, across the window: the drag keeps that distance, so
 * taking hold moves nothing. 0 for a press elsewhere on the track, which brings the knob to the pointer.
 * @param {number} pointer where the pointer went down
 * @param {number} percent the zoom then
 * @param {{ left: number, width: number }} track
 */
export const grabOffset = (pointer, percent, track) => (Math.abs(zoomAtPointer(pointer, track) - percent) <= zoomStep ? pointer - pointerAtZoom(percent, track) : 0);

/** How much of the slider's track is filled at a zoom (the --fill of .set-range). @param {number} percent */
export const zoomFill = percent => `${((clampZoom(percent) - minZoom) / (maxZoom - minZoom)) * PERCENT}%`;

/**
 * The slider and its percentage.
 * @param {number} percent the zoom now
 * @param {string} [valueClass] more classes for the percentage, as where it sits needs
 */
export const zoomSliderHtml = (percent, valueClass = '') => `<input class="set-range ${ZOOM_SLIDER_CLASS}" type="range" min="${minZoom}" max="${maxZoom}" step="${zoomStep}" value="${percent}" style="--fill:${zoomFill(percent)}" aria-label="Zoom" title="Zoom (Ctrl Shift + and -)">`
  + `<button class="${ZOOM_VALUE_CLASS}${valueClass ? ` ${valueClass}` : ''}" title="Reset zoom (Ctrl Shift 0)">${zoomText(percent)}</button>`;
