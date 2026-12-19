// @ts-check
// The controls bound to a setting (controls.js: choices, switches, flags, sliders), wherever they are: Settings' page
// (settings.js) and the Quick bar's theme picker (js/themepickerbg.js). Each shows its setting's value, saves a change
// through the caller's `save`, and a row whose needs aren't met is greyed out.

import { getSetting } from '../store.js';
import { setRange, needsUnmet, greyOut } from './controls.js';

/** The sliders bound to a setting (controls.js slider). */
export const RANGE_SETTING = 'input[data-range-setting]';

/** Saves a setting from a bound control. @typedef {(key: string, value: unknown) => void} SaveSetting */

/**
 * A slider at a value: its fill, and the value beside it with its unit.
 * @param {HTMLInputElement} range
 * @param {number} value
 */
export function showRange(range, value) {
  setRange(range, value);
  const shown = range.nextElementSibling;
  if (shown) shown.textContent = `${value}${range.dataset.unit ?? ''}`;
}

/**
 * Shows the settings in the bound choices, switches, flags and sliders under `root` (selects are the caller's).
 * @param {ParentNode} root
 */
export function syncBound(root) {
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('[data-setting]'))) {
    const value = getSetting(/** @type {string} */ (el.dataset.setting));
    if (el.classList.contains('seg')) {
      const options = [.../** @type {NodeListOf<HTMLElement>} */ (el.querySelectorAll('[data-value]'))];
      const known = options.some(b => String(value) === b.dataset.value);
      options.forEach((b, i) => b.classList.toggle('on', known ? String(value) === b.dataset.value
        : i === 0 && el.dataset.firstIfNone !== undefined));
    } else if (el.classList.contains('switch')) {
      el.setAttribute('aria-checked', String(!!value));
    }
  }
  for (const flag of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('[data-flag]'))) {
    const on = !!getSetting(/** @type {string} */ (flag.dataset.flag));
    flag.classList.toggle('on', on);
    flag.setAttribute('aria-pressed', String(on));
  }
  for (const range of /** @type {NodeListOf<HTMLInputElement>} */ (root.querySelectorAll(RANGE_SETTING))) {
    showRange(range, Number(getSetting(/** @type {string} */ (range.dataset.rangeSetting))));
  }
}

/**
 * Greys out the rows under `root` whose needs (controls.js row) aren't met, and makes the others usable again.
 * @param {ParentNode} root
 */
export function greyByNeeds(root) {
  for (const row of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('[data-needs]'))) {
    greyOut(row, needsUnmet(/** @type {string} */ (row.dataset.needs), getSetting));
  }
}

/**
 * A click on a bound choice, flag or switch: saves its new value. True when it was one.
 * @param {Element} target
 * @param {SaveSetting} save
 */
export function boundClick(target, save) {
  const option = /** @type {HTMLElement | null} */ (target.closest('.seg[data-setting] [data-value]'));
  if (option) {
    const key = /** @type {string} */ (/** @type {HTMLElement} */ (option.closest('[data-setting]')).dataset.setting);
    const raw = option.dataset.value;
    save(key, typeof getSetting(key) === 'number' ? Number(raw) : raw);
    return true;
  }
  const flag = /** @type {HTMLElement | null} */ (target.closest('[data-flag]'));
  if (flag) {
    save(/** @type {string} */ (flag.dataset.flag), !getSetting(/** @type {string} */ (flag.dataset.flag)));
    return true;
  }
  const sw = /** @type {HTMLElement | null} */ (target.closest('.switch[data-setting]'));
  if (!sw) return false;
  save(/** @type {string} */ (sw.dataset.setting), !getSetting(/** @type {string} */ (sw.dataset.setting)));
  return true;
}

/**
 * A bound slider moved: it shows its value and saves it as it moves, so what it changes shows at once. True when it was one.
 * @param {Element} target
 * @param {SaveSetting} save
 */
export function boundInput(target, save) {
  if (!target.matches(RANGE_SETTING)) return false;
  const range = /** @type {HTMLInputElement} */ (target);
  showRange(range, Number(range.value));
  save(/** @type {string} */ (range.dataset.rangeSetting), Number(range.value));
  return true;
}
