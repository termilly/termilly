// @ts-check
// A text brightness slider, wherever a font's brightness is set: Settings › Appearance › Text and the Quick bar
// Appearance picker's Layout tab. It saves as it moves, in tenths of a step, so the text changes while it's dragged.

import { getSetting } from './store.js';
import { setRange } from './settings/controls.js';
import { allowedBrightness, brightnessText, BRIGHTNESS, BRIGHTNESS_STEP } from './textbrightness.js';

/** The brightness sliders: the setting each one sets. */
export const BRIGHTNESS_SLIDER = 'input[data-bright-range]';

/**
 * A slider for a setting's brightness with its value beside it; Settings' card changes the setting with its font switch.
 * @param {string} key
 * @param {string} label
 */
export const brightnessSliderHtml = (key, label) => `<div class="size-control bright-slider">
  <input class="set-range" type="range" min="${BRIGHTNESS.min}" max="${BRIGHTNESS.max}" step="${BRIGHTNESS_STEP}" data-bright-range="${key}" aria-label="${label}">
  <span class="font-step-value"></span></div>`;

/**
 * A slider at a level: its fill, and the level by name beside it.
 * @param {HTMLInputElement} range
 * @param {number} level
 */
export function showBrightness(range, level) {
  setRange(range, level);
  const shown = range.nextElementSibling;
  if (shown) shown.textContent = brightnessText(level);
}

/**
 * Each brightness slider under `root` at its setting.
 * @param {ParentNode} root
 */
export function syncBrightness(root) {
  for (const range of /** @type {NodeListOf<HTMLInputElement>} */ (root.querySelectorAll(BRIGHTNESS_SLIDER))) {
    showBrightness(range, getSetting(/** @type {string} */ (range.dataset.brightRange)) ?? 0);
  }
}

/**
 * A brightness slider moved: it shows its level and saves it. True when it was one.
 * @param {Element} target
 * @param {import('./settings/bound.js').SaveSetting} save
 */
export function brightnessInput(target, save) {
  if (!target.matches(BRIGHTNESS_SLIDER)) return false;
  const range = /** @type {HTMLInputElement} */ (target);
  const level = allowedBrightness(Number(range.value));
  showBrightness(range, level);
  save(/** @type {string} */ (range.dataset.brightRange), level);
  return true;
}
