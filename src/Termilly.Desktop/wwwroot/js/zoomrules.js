// @ts-check
// The app's zoom (the whole app's size in percent) as - and + around its percentage: what the window status bar and
// Settings › Appearance › Text both show. No page here: the rules and the HTML only (js/zoomsteps.js makes it work).

import { INTERFACE_SETTINGS } from './constants.js';

const { defaultZoom, minZoom, maxZoom, zoomStep } = INTERFACE_SETTINGS;

/** The two buttons and the percentage between them, which goes back to the designed size. */
export const ZOOM_OUT_CLASS = 'zoom-out';
export const ZOOM_IN_CLASS = 'zoom-in';
export const ZOOM_VALUE_CLASS = 'zoom-value';

export const MINUS_ICON = '<svg viewBox="0 0 12 12"><path d="M2.5 6h7"/></svg>';
export const PLUS_ICON = '<svg viewBox="0 0 12 12"><path d="M6 2.5v7M2.5 6h7"/></svg>';

/** A zoom inside the range the host accepts. @param {number} percent */
export const clampZoom = percent => Math.min(maxZoom, Math.max(minZoom, percent));

/** The zoom of these settings; the designed size until one is set. @param {{ interface?: { zoom?: number } }} settings */
export const zoomOf = settings => settings.interface?.zoom ?? defaultZoom;

/** A zoom some steps on (or back, below 0), inside the range. @param {number} percent @param {number} steps */
export const zoomStepped = (percent, steps) => clampZoom(percent + steps * zoomStep);

/** @param {number} percent */
export const zoomText = percent => `${percent}%`;

/**
 * The - and + buttons around the percentage.
 * @param {number} percent the zoom now
 * @param {string} [buttonClass] more classes for each of the three, as where they sit needs
 */
export function zoomStepsHtml(percent, buttonClass = '') {
  const more = buttonClass ? ` ${buttonClass}` : '';
  return `<button class="${ZOOM_OUT_CLASS}${more}" title="Zoom out (Ctrl Shift -)" aria-label="Zoom out">${MINUS_ICON}</button>`
    + `<button class="${ZOOM_VALUE_CLASS}${more}" title="Reset zoom (Ctrl Shift 0)">${zoomText(percent)}</button>`
    + `<button class="${ZOOM_IN_CLASS}${more}" title="Zoom in (Ctrl Shift +)" aria-label="Zoom in">${PLUS_ICON}</button>`;
}
