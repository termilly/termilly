// @ts-check
// Number boxes with minus and plus buttons bound to a setting (controls.js stepper): they show the setting's value,
// and save a step or what was typed, kept in range (steppedvalue.js).

import { stepped, typed } from '../steppedvalue.js';
import { find, targetOf } from '../dom.js';

/** The number box of a stepper, which carries its setting and range. */
const BOX = 'input[data-step-setting]';
const STEPPER = '.stepper';

/** @typedef {(key: string) => unknown} ReadSetting */
/** @typedef {(key: string, value: number) => void} SaveSetting */

/** @param {HTMLInputElement} box */
const rangeOf = box => ({ min: Number(box.min), max: Number(box.max), step: Number(box.step) });

/** @param {HTMLInputElement} box */
const keyOf = box => /** @type {string} */ (box.dataset.stepSetting);

/**
 * Shows each stepper's setting.
 * @param {HTMLElement} root
 * @param {ReadSetting} setting
 */
export function syncSteppers(root, setting) {
  for (const box of /** @type {NodeListOf<HTMLInputElement>} */ (root.querySelectorAll(BOX))) box.value = String(setting(keyOf(box)));
}

/**
 * Saves a step when a stepper's minus or plus is clicked; whether it was one.
 * @param {Event} e
 * @param {ReadSetting} setting
 * @param {SaveSetting} save
 */
export function stepClicked(e, setting, save) {
  const button = /** @type {HTMLElement | null} */ (targetOf(e).closest(`${STEPPER} [data-step]`));
  if (!button) return false;
  const box = /** @type {HTMLInputElement} */ (find(/** @type {HTMLElement} */ (button.closest(STEPPER)), BOX));
  save(keyOf(box), stepped(Number(setting(keyOf(box))), Number(button.dataset.step), rangeOf(box)));
  return true;
}

/**
 * Saves what was typed in a stepper's box, kept in range, and shows what was kept; whether it was one.
 * @param {Event} e
 * @param {ReadSetting} setting
 * @param {SaveSetting} save
 */
export function stepTyped(e, setting, save) {
  const box = /** @type {HTMLInputElement} */ (targetOf(e));
  if (!box.matches(BOX)) return false;
  const value = typed(box.value, Number(setting(keyOf(box))), rangeOf(box));
  box.value = String(value);
  save(keyOf(box), value);
  return true;
}
