// @ts-check
// A slider for a font's level of something (its brightness, its weight), wherever that is set: Settings › Appearance ›
// Text and the Quick bar Appearance picker's Layout tab. It saves as it moves, so the text changes while it's dragged.

import { getSetting } from './store.js';
import { setRange } from './settings/controls.js';

/**
 * @typedef {object} LevelKind
 * @property {string} name what marks its sliders (data-<name>-range), which hold the setting each one sets
 * @property {{ min: number, max: number }} range
 * @property {number} step
 * @property {(level: number) => string} text a level by name
 * @property {(level: number) => number} allowed a level as it's kept
 */

/**
 * A slider at a level: its fill, and the level by name beside it.
 * @param {LevelKind} kind
 * @param {HTMLInputElement} range
 * @param {number} level
 */
function show(kind, range, level) {
  setRange(range, level);
  const shown = range.nextElementSibling;
  if (shown) shown.textContent = kind.text(level);
}

/**
 * A slider for a setting with its value beside it.
 * @param {LevelKind} kind
 * @param {string} setting
 * @param {string} label
 */
const sliderHtml = ({ name, range: { min, max }, step }, setting, label) => `<div class="size-control level-slider">
  <input class="set-range" type="range" min="${min}" max="${max}" step="${step}" data-${name}-range="${setting}" aria-label="${label}">
  <span class="font-step-value"></span></div>`;

/** @param {LevelKind} kind */
export function levelSlider(kind) {
  const key = `${kind.name}Range`;
  const selector = `input[data-${kind.name}-range]`;
  return Object.freeze({
    html: (/** @type {string} */ setting, /** @type {string} */ label) => sliderHtml(kind, setting, label),

    /**
     * Points the one slider under `root` at a setting: Settings' card changes it with its font switch.
     * @param {ParentNode} root
     * @param {string} setting
     */
    point(root, setting) {
      const range = /** @type {HTMLInputElement} */ (root.querySelector(selector));
      range.dataset[key] = setting;
      show(kind, range, getSetting(setting) ?? 0);
    },

    /**
     * Each slider under `root` at its setting.
     * @param {ParentNode} root
     */
    sync(root) {
      for (const range of /** @type {NodeListOf<HTMLInputElement>} */ (root.querySelectorAll(selector))) {
        show(kind, range, getSetting(/** @type {string} */ (range.dataset[key])) ?? 0);
      }
    },

    /**
     * A slider moved: it shows its level and saves it. True when it was one of these.
     * @param {Element} target
     * @param {import('./settings/bound.js').SaveSetting} save
     */
    input(target, save) {
      if (!target.matches(selector)) return false;
      const range = /** @type {HTMLInputElement} */ (target);
      const level = kind.allowed(Number(range.value));
      show(kind, range, level);
      save(/** @type {string} */ (range.dataset[key]), level);
      return true;
    },
  });
}
